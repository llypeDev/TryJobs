import type { SVGProps } from "react";

export function TryJobsLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <rect width="128" height="128" rx="28" fill="#3f6212" />
      <path
        d="M34 67 L55 88 L96 44"
        fill="none"
        stroke="#f7fee7"
        strokeWidth="14"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
