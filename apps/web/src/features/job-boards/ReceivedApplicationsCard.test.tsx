import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";

import en from "../../../messages/en.json";

import { ReceivedApplicationsCard } from "./ReceivedApplicationsCard";

const render = (element: React.ReactElement) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {element}
    </NextIntlClientProvider>,
  );

describe("ReceivedApplicationsCard", () => {
  it("counts the integration apart from other links and leads to the candidates", () => {
    const markup = render(
      <ReceivedApplicationsCard
        source="google"
        received={{ integration: 2, other: 1, lastAt: new Date("2026-12-20T12:00:00Z") }}
      />,
    );
    expect(markup).toContain("Last 90 days");
    expect(markup).toContain("2 applications came through this integration.");
    expect(markup).toContain("The last one was on Dec 20, 2026.");
    expect(markup).toContain("1 other application has Google as its source, but came through another link.");
    expect(markup).toContain('href="/dashboard/candidates?source=google"');
  });

  it("says when nothing came yet, without a link to an empty list", () => {
    const markup = render(<ReceivedApplicationsCard source="jooble" received={{ integration: 0, other: 0, lastAt: null }} />);
    expect(markup).toContain("No applications came through this integration.");
    expect(markup).not.toContain("<a ");
  });

  it("has no single source to show for the feed of other sites", () => {
    const markup = render(<ReceivedApplicationsCard received={{ integration: 3, other: 0, lastAt: null }} />);
    expect(markup).toContain("3 applications came through this integration.");
    expect(markup).not.toContain("<a ");
  });
});
