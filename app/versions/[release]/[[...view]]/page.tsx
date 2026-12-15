"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import { screens } from "@/app/_versions/screens";

export default function SavedRelease() {
  const {release, view} = useParams<{release:string;view?:string[]}>();
  const {user, loading} = useAuth();
  const entry = Object.hasOwn(screens,release) ? screens[release] : undefined;
  const Screen = !view ? entry?.app : view.length===1 && view[0]==="standby" ? entry?.standby : undefined;
  if (!Screen || loading || !user) {
    return <main className="grid min-h-dvh place-content-center gap-5 bg-[#11131d] p-6 text-center text-white">
      <p>{!Screen ? "This version is unavailable." : loading ? "Opening Atlas…" : "Sign in to open saved versions."}</p>
      {!loading && <Link className="text-[#9fb1ff]" href="/">Return to latest Atlas</Link>}
    </main>;
  }
  return <Screen key={user.id+release} scope={user.id}/>;
}
