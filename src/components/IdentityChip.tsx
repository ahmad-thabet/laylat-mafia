"use client";
import { useEffect, useState } from "react";
import { VerifiedBadge } from "./common";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiFetch, clearToken, profileKey, readToken } from "@/lib/client";

type Me = { name: string; avatar: string; verified?: boolean };

export function IdentityChip() {
  const th = useTranslations("home");
  const tp = useTranslations("profile");
  const [me, setMe] = useState<Me | null | "loading">("loading");
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const tk = readToken(profileKey);
    if (!tk) {
      setMe(null);
      return;
    }
    apiFetch<{ profile: Me }>("/api/profile", { token: tk })
      .then((d) => setMe({ name: d.profile.name, avatar: d.profile.avatar, verified: !!d.profile.verified }))
      .catch(() => {
        clearToken(profileKey);
        setMe(null);
      });
  }, []);

  if (me === "loading") return null;
  if (!me) {
    return (
      <Link href="/profile" className="btn btn-ghost w-full">
        👤 {th("signInOrPick")}
      </Link>
    );
  }
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={menu}
        aria-label={th("hi", { name: me.name })}
        title={me.name}
        onClick={() => setMenu((m) => !m)}
        className="panel flex min-h-12 w-full items-center gap-2"
      >
        <span aria-hidden className="emoji-font text-xl">
          {me.avatar}
        </span>
        <span dir="auto" className="truncate font-bold" style={{ unicodeBidi: "plaintext" }}>
          {th("hi", { name: me.name })}
        </span>
        {me.verified && <VerifiedBadge />}
      </button>
      {menu && (
        <div role="menu" className="panel absolute end-0 z-10 mt-1 w-full space-y-1">
          <Link role="menuitem" href="/profile" className="btn btn-ghost w-full" onClick={() => setMenu(false)}>
            👤 {tp("link")}
          </Link>
          <button
            role="menuitem"
            type="button"
            className="btn btn-ghost w-full"
            onClick={() => {
              clearToken(profileKey);
              setMenu(false);
              setMe(null);
            }}
          >
            {tp("signOut")}
          </button>
        </div>
      )}
    </div>
  );
}
