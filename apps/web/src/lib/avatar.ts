export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  if (parts.length === 1) {
    return parts[0][0]?.toUpperCase() ?? "?";
  }

  const first = parts[0][0] ?? "";
  const last = parts[parts.length - 1][0] ?? "";

  return `${first}${last}`.toUpperCase();
}

export function getAvatarColor(name: string): string {
  // White initials need 4.5:1 on every one of these.
  const colors = [
    "bg-red-600",
    "bg-orange-700",
    "bg-amber-700",
    "bg-emerald-700",
    "bg-teal-700",
    "bg-cyan-700",
    "bg-blue-600",
    "bg-violet-600",
    "bg-purple-600",
    "bg-pink-600",
  ];
  let hash = 0;

  for (let index = 0; index < name.length; index += 1) {
    hash = name.charCodeAt(index) + ((hash << 5) - hash);
  }

  return colors[Math.abs(hash) % colors.length] ?? "bg-stone-500";
}
