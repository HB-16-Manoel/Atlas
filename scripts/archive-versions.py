"""Export signed-in UI snapshots from main. Run from repo root with full git history.
Commit generated sources so hosting builds never require Git or a token.
"""
import hashlib, io, json, posixpath, re, subprocess, tarfile
from pathlib import Path

out = Path("app/_versions")
def git(*args):
    return subprocess.check_output(["git", *args])

def key(v):
    return tuple(map(int,v.split(".")))

live = json.loads(Path("package.json").read_text())["version"]
refs = {"1.0.0":"14b868d", "2.0.0":"17508bb"}
for sha in git("log","--first-parent","--format=%H","--","package.json").decode().splitlines():
    v = json.loads(git("show",sha+":package.json"))["version"]
    if (2,1,0) <= key(v) < key(live):
        refs.setdefault(v,sha)
if "2.3.0" not in refs or len(refs)<25:
    raise RuntimeError("Full Atlas history required")

# Only the newest release of a previous major is selectable.
def archive_list(releases, current):
    ordered = sorted(releases, key=key, reverse=True)
    keep = []
    seen = set()
    for v in ordered:
        major = key(v)[0]
        if major == key(current)[0] or major not in seen:
            keep.append(v)
        seen.add(major)
    return keep

assert archive_list(["1.0.0","2.1.9","2.1.10","3.0.0","3.1.0"],"3.1.1") == [
    "3.1.0","3.0.0","2.1.10","1.0.0"]
versions = archive_list(refs, live)
cache = {}
routes = {}
for version in reversed(versions):
    sha = refs[version]
    legacy = version=="1.0.0"
    tar = tarfile.open(fileobj=io.BytesIO(git("archive","--format=tar",sha,"app")))
    files = {f.name:tar.extractfile(f).read().decode().replace("\r\n","\n")
             for f in tar if f.isfile() and f.name.endswith((".tsx",".ts",".css"))}
    emitted = {}
    def export(path):
        if path in emitted:
            return emitted[path]
        text = files[path]
        if legacy and path=="app/page.tsx":
            text = text.replace('"use client";','"use client";\nimport { seedEmptyV1 } from "@/app/_versions/v1Samples";')
            text = text.replace("function AtlasApp() {", """function AtlasApp({scope}: {scope:string}) {
  const [hasExamples, setHasExamples] = useState(false);
  useEffect(() => {
    try {
      seedEmptyV1(scope);
      setHasExamples(localStorage.getItem("atlas-v1:"+scope+":samples")==="added");
    } catch {
      console.warn("V1 sample data could not be loaded.");
    }
  }, [scope]);""")
            text = re.sub(r'"atlas-([a-z-]+)"',r'`atlas-v1:${scope}:\1`',text)
            text = text.replace('<nav className="mt-10','<VersionButton />\n          <p className="mt-2 text-xs text-white/60">V1 · On this device only{hasExamples && <span className="block text-[#9fb1ff]">Includes sample data</span>}</p>\n          <nav className="mt-10')
        if path=="app/components/Goals.tsx":
            text = text.replace("perform(action: () => Promise<void>)","perform(action: () => Promise<unknown>)")
        if not legacy and path=="app/page.tsx" and "<VersionButton" not in text:
            text = re.sub(r' *import \{ version \} from ".*package.json";','',text)
            text = re.sub(r' *<div className="[^"]*">\s*Atlas <span [^>]+>v\{version\}</span>\s*</div>', '', text)
            text = text.replace("function DesktopSidebar({","function DesktopSidebar({\n  syncStatus,")
            text = text.replace("function DesktopSidebar({\n  syncStatus,\n  activePage,\n  onSelect,\n}: {","function DesktopSidebar({\n  syncStatus,\n  activePage,\n  onSelect,\n}: {\n  syncStatus: string;")
            text = text.replace('<DesktopSidebar','<DesktopSidebar syncStatus={syncStatus}')
            text = text.replace('      </div>\n    </aside>', '        <VersionButton syncStatus={syncStatus} />\n      </div>\n    </aside>')
        if path=="app/components/Settings.tsx":
            text = re.sub(r'import \{ version \} from ".*package.json";','',text)
            text = re.sub(r'<p [^>]+>\s*Atlas v\{version\}\s*</p>', '', text)
            if "<VersionButton" not in text: text = text.replace('</section>', '</section>\n      <div className="mt-4 md:hidden"><VersionButton syncStatus={syncStatus} /></div>',1)
            if '"/standby"' in text:
                text = text.replace('standby ? "/" : "/standby"', 'standby ? base : base + "/standby"')
                text = text.replace('  const router = useRouter();','  const router = useRouter();\n  const base = useArchiveBase();')
        if path=="app/standby/page.tsx":
            text = text.replace('export default function StandbyPage() {','export default function StandbyPage() {\n  const base = useArchiveBase();')
            text = text.replace('href="/"','href={base}').replace('atlas-standby-v1:', 'atlas-archive:${base}:')
            text = text.replace('  const key = `atlas-archive:', '  const base = useArchiveBase();\n  const key = `atlas-archive:')
            text = text.replace('<Link href={base}>Open Atlas','<Link href="/">Open latest Atlas')
            text = text.replace('<Link href={project.href}>Open Atlas','<Link href={project.href}>Open latest Atlas')

        if "<VersionButton" in text or 'useArchiveBase()' in text:
            text = re.sub(r'import \{ VersionButton \} from "[^"]+";', '', text)
            imports = ', '.join(x for x in ['VersionButton','useArchiveBase'] if x in text)
            text = text.replace('"use client";','"use client";\nimport { '+imports+' } from "@/app/components/VersionButton";',1)
        if path=="app/page.tsx" and '<VersionButton' not in text:
            raise RuntimeError("Missing exit on "+version)
        def resolve(m):
            raw = m[1]
            dep = posixpath.normpath(posixpath.join(posixpath.dirname(path),raw))
            clean = dep.removesuffix(".ts")
            # Live auth, cloud hooks and write paths are shared. No old server code.
            if clean.startswith(("app/hooks/","app/lib/data/","app/lib/supabase/","app/lib/auth/")) or clean in (
                "app/components/AuthProvider","app/components/SettingsTarget","app/components/VersionButton"):
                return 'from "@/'+clean+'"'
            if not legacy and clean=="app/components/Planning" and path!="app/page.tsx":
                return 'from "@/app/components/Planning"'
            target = next(x for x in [dep,dep+".tsx",dep+".ts"] if x in files)
            return 'from "'+export(target)+'"'
        text = re.sub(r'from "(\.[^"]+)"',resolve,text)
        digest = hashlib.sha256(text.encode()).hexdigest()[:12]
        if digest not in cache:
            name = path.split('/')[-1]
            if name=="page.tsx":
                name="Standby.tsx" if "/standby/" in path else "Atlas.tsx"
            dest = out/"snapshots"/version/name
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(("\n".join(line.rstrip() for line in text.splitlines()).rstrip()+"\n").encode())
            cache[digest] = "@/"+str(dest.as_posix() if name.endswith(".css") else dest.with_suffix("").as_posix())
        emitted[path] = cache[digest]
        return emitted[path]
    routes[version] = {"app":export("app/page.tsx")}
    if "app/standby/page.tsx" in files:
        routes[version]["standby"]=export("app/standby/page.tsx")
with (out/"screens.ts").open("w",encoding="utf8") as f:
    f.write('// Generated by scripts/archive-versions.py\nimport dynamic from "next/dynamic";\nimport type { ComponentType } from "react";\n')
    f.write('type Screen = ComponentType<{scope:string}>;\nexport const screens: Record<string,{app:Screen;standby?:Screen}> = {\n')
    for v in versions:
        f.write('  "'+v+'": { '+', '.join(k+': dynamic<{scope:string}>(() => import("'+path+'"))' for k,path in routes[v].items())+' },\n')
    f.write('};\n')
(out/"versions.json").write_text(json.dumps({v:refs[v][:10] for v in versions},indent=2)+"\n")
print(len(versions),"releases,",len(cache),"distinct modules")
