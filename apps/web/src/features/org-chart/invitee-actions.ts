"use server";

import {
  findInvitees,
  getInviteChart,
  listWaitingInvitees,
  searchInvitees,
} from "./invitees";
import type { InviteChart, Invitee } from "./invitees-shared";

/** What the invite sheet offers from the org chart, or null when it offers nothing. */
export async function getInviteChartAction(): Promise<InviteChart | null> {
  return getInviteChart();
}

/** People of the org chart to invite, by name, job title or employee number. */
export async function searchInviteesAction(query: string): Promise<Invitee[]> {
  return searchInvitees(String(query ?? ""));
}

/** Who each employee number in an imported file stands for. */
export async function findInviteesAction(numbers: string[]): Promise<Map<string, Invitee>> {
  if (!Array.isArray(numbers)) return new Map();
  return findInvitees(numbers.filter((number) => typeof number === "string"));
}

/** Everyone with no account yet whose job title suggests a role. */
export async function listWaitingInviteesAction(role: string): Promise<Invitee[]> {
  return listWaitingInvitees(String(role ?? ""));
}
