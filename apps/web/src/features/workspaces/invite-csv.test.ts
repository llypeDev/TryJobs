import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/csv";

import { invitesFromCsv } from "./invite-csv";

const ROLES = [
  { key: "recruiter", name: "Recrutador" },
  { key: "gerente-de-loja", name: "Gerente de loja" },
];
const read = (text: string, defaultRole = "") =>
  invitesFromCsv(parseCsv(text), ROLES, defaultRole);

describe("people to invite from a file", () => {
  it("reads the role by its name or its key, whatever the accents and capitals", () => {
    expect(
      read("Nome,E-mail,Função\nAna,ANA@example.test,gerente de LOJA\nBeto,beto@example.test,recruiter"),
    ).toEqual([
      { email: "ana@example.test", role: "gerente-de-loja" },
      { email: "beto@example.test", role: "recruiter" },
    ]);
  });

  it("uses the role chosen on the screen only where the file names none", () => {
    expect(read("email,role\nana@example.test,\nbeto@example.test,recruiter", "gerente-de-loja")).toEqual([
      { email: "ana@example.test", role: "gerente-de-loja" },
      { email: "beto@example.test", role: "recruiter" },
    ]);
  });

  it("leaves a role it does not know for a person to choose", () => {
    expect(read("email,role\nana@example.test,owner\nbeto@example.test,Diretor", "recruiter")).toEqual([
      { email: "ana@example.test", role: "" },
      { email: "beto@example.test", role: "" },
    ]);
  });

  it("reads a plain list of addresses and drops what is not one", () => {
    expect(read("ana@example.test\nnot an address\nbeto@example.test")).toEqual([
      { email: "ana@example.test", role: "" },
      { email: "beto@example.test", role: "" },
    ]);
  });
});
