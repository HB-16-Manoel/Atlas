const repos = ["Atlas","Monte","Scribble","School-Portal"];

export async function GET(request: Request) {
  const project = new URL(request.url).searchParams.get("project") ?? "Atlas";
  if (!repos.includes(project)) return Response.json({ error: "Unknown project" }, { status: 404 });
  try {
    const response = await fetch(`https://api.github.com/repos/HB-16-Manoel/${project}/commits?per_page=3`, {
      headers: { Accept: "application/vnd.github+json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("GitHub unavailable");
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length) throw new Error("No commits");
    const recent = rows.map(({ sha, commit }) => {
      if (typeof sha !== "string" || !/^[a-f0-9]{40}$/i.test(sha) ||
          typeof commit?.message !== "string" || !Number.isFinite(Date.parse(commit?.committer?.date))) {
        throw new Error("Unexpected commit response");
      }
      return {sha, message: commit.message, date: commit.committer.date};
    });
    return Response.json({ ...recent[0], recent, branch: project === "Atlas" ? "main" : "" }, {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=300" },
    });
  } catch {
    return Response.json({ error: "GitHub is temporarily unavailable." }, { status: 503 });
  }
}
