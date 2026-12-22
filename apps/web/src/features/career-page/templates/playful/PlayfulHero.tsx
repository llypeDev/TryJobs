import type { CareerPageConfig } from "@/features/career-page/config";

/**
 * Top of every Playful page: the image band and the workspace logo that
 * overlaps it. The list page and the job pages share it, so the banner is cut
 * the same way and the logo keeps one size across the career site.
 */
export function PlayfulHero({
  name,
  logo,
  image,
  accent,
  hero,
  children,
}: {
  name: string;
  logo: string | null;
  image: string | null;
  accent: string;
  /** The builder's colour wash over the band. */
  hero: Pick<CareerPageConfig["hero"], "overlay" | "overlayFrom" | "overlayTo">;
  /** Sits next to the logo, below the band, never on top of the image. */
  children?: React.ReactNode;
}) {
  const washFrom = hero.overlayFrom ?? `${accent}E6`;
  const washTo = hero.overlayTo ?? `${accent}00`;

  return (
    <header className="relative">
      <div
        className="relative h-56 w-full overflow-hidden sm:h-72"
        style={
          image
            ? {
                backgroundImage: `url(${JSON.stringify(image)})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
              }
            : { backgroundColor: accent }
        }
      >
        {hero.overlay === "gradient" && (
          <div
            className="absolute inset-0"
            style={{
              background: `linear-gradient(90deg, ${washFrom} 0%, ${washTo} 100%)`,
            }}
          />
        )}
      </div>

      <div className="mx-auto flex max-w-5xl items-end gap-4 px-6">
        {/* An uploaded logo sets its own shape: it sits on the hero as is,
            with only a soft shadow. The initial fallback keeps the framed card. */}
        <div
          className={
            logo
              ? "relative -mt-12 flex size-24 shrink-0 items-center justify-center sm:size-28"
              : "relative -mt-12 flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-900 sm:size-28"
          }
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- workspace logo from storage
            <img src={logo} alt={name} className="size-full object-contain drop-shadow-lg" />
          ) : (
            <span className="text-3xl font-semibold" style={{ color: accent }}>
              {name.charAt(0).toUpperCase()}
            </span>
          )}
        </div>
        {children}
      </div>
    </header>
  );
}
