import { cn } from "@/lib/utils";

import type { JobBoardId } from "./catalog";

/**
 * Each site's own mark, served from this app (`public/brands/job-boards`) so
 * the page doesn't depend on, or tell, another server. The marks belong to
 * their owners and only identify the site.
 */
const LOGO_FILE: Record<JobBoardId, string> = {
  linkedin: "linkedin.svg",
  infojobs: "infojobs.png",
  indeed: "indeed.svg",
  catho: "catho.svg",
  google: "google.svg",
  jooble: "jooble.png",
  adzuna: "adzuna.png",
  talentcom: "talentcom.png",
  careerjet: "careerjet.png",
  jobrapido: "jobrapido.png",
  jobted: "jobted.png",
  trampos: "trampos.svg",
  riovagas: "riovagas.png",
  symplicity: "symplicity.png",
  yduqs: "yduqs.png",
};

export function jobBoardLogo(id: JobBoardId) {
  return function JobBoardLogo({ className }: { className?: string }) {
    return (
      // The name is always written next to the mark, so the image is decorative.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/brands/job-boards/${LOGO_FILE[id]}`} alt="" className={cn("object-contain", className)} />
    );
  };
}
