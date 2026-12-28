import { DirectoryCardSkeleton, PageTitleRowSkeleton, SkeletonRegion } from "@/components/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors jobs/templates/page.tsx: title + actions, tab pills, template table card. */
export default function JobTemplatesLoading() {
  return (
    <SkeletonRegion className="space-y-5">
      <PageTitleRowSkeleton titleWidth="w-40" actionWidths={["w-44", "w-36"]} />
      <div className="flex w-fit items-center gap-1.5">
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-24 rounded-full" />
        <Skeleton className="h-8 w-20 rounded-full" />
      </div>
      <DirectoryCardSkeleton
        variant="human"
        countButton={false}
        identity="chip"
        chips={["w-32"]}
        columns={[
          { width: "w-20", hide: "sm" },
          { width: "w-32", hide: "md" },
          { width: "w-20", hide: "lg" },
          { width: "w-20", pill: true },
        ]}
      />
    </SkeletonRegion>
  );
}
