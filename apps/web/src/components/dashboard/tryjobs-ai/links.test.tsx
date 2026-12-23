import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";

import { AnswerLink } from "./AnswerLink";
import { UiBlocks } from "./UiBlocks";

vi.mock("@/features/tasks/actions", () => ({ updateTask: vi.fn() }));
// Marks what goes through the router, which loads its target ahead of a click.
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: React.ReactNode }) => (
    <a data-router="" href={href}>
      {children}
    </a>
  ),
}));

const OUTSIDE = ["https://example.test/a", "//example.test/a", "/\\example.test/a"];

describe("AnswerLink", () => {
  it("sends a page of TryJobs through the router", () => {
    expect(renderToStaticMarkup(<AnswerLink href="/dashboard/candidates/c1">Ana</AnswerLink>)).toBe(
      '<a data-router="" href="/dashboard/candidates/c1">Ana</a>',
    );
  });

  it.each(OUTSIDE)("opens %s in a new tab, outside the router", (href) => {
    const html = renderToStaticMarkup(<AnswerLink href={href}>Site</AnswerLink>);
    expect(html).not.toContain("data-router");
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});

describe("task list block", () => {
  function taskList(href?: string) {
    const input = { blocks: [{ kind: "task_list", items: [{ title: "Give feedback", href }] }] };
    return renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <UiBlocks input={input} onSend={() => undefined} />
      </NextIntlClientProvider>,
    );
  }

  it("links a task to a page of TryJobs", () => {
    expect(taskList("/dashboard/tasks")).toContain('<a data-router="" href="/dashboard/tasks">Give feedback</a>');
  });

  it.each(OUTSIDE)("shows the title without a link for %s", (href) => {
    const html = taskList(href);
    expect(html).toContain("Give feedback");
    expect(html).not.toContain("<a ");
  });
});
