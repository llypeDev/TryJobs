import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/csv";

import { invitesFromCsv } from "./invite-csv";

const ROLES = [
  { key: "recruiter", name: "Recrutador" },
  { key: "gerente-de-loja", name: "Gerente de loja" },
];
const read = (text: string, delimiter = ",") => invitesFromCsv(parseCsv(text, delimiter), ROLES);
const row = (email: string, role: string | null = null, employeeNumber: string | null = null) => ({
  email,
  role,
  employeeNumber,
});

describe("people to invite from a file", () => {
  it("reads the role by its name or its key, whatever the accents and capitals", () => {
    expect(
      read("Nome,E-mail,Função\nAna,ANA@example.test,gerente de LOJA\nBeto,beto@example.test,recruiter"),
    ).toEqual([row("ana@example.test", "gerente-de-loja"), row("beto@example.test", "recruiter")]);
  });

  it("tells a row that names no role from one that names a role we do not know", () => {
    expect(
      read("email,role\nana@example.test,\nbeto@example.test,owner\ncaio@example.test,Diretor"),
    ).toEqual([row("ana@example.test"), row("beto@example.test", ""), row("caio@example.test", "")]);
  });

  it("reads a plain list of addresses and drops what is not one", () => {
    expect(read("ana@mail.example.test\nnot an address\nbeto@example.test")).toEqual([
      row("ana@mail.example.test"),
      row("beto@example.test"),
    ]);
  });

  it("reads who each person is, and keeps a row whose address is missing or wrong", () => {
    expect(
      read(
        "Matrícula;Nome;Função;E-mail\n1001;Ana;;ana@example.test\n1002;Beto;;\n1003;Caio;;caio@\n;Duda;;duda@",
        ";",
      ),
    ).toEqual([
      row("ana@example.test", null, "1001"),
      row("", null, "1002"),
      row("caio@", null, "1003"),
    ]);
  });

  it("finds the header below a title, and takes the column names shown on screen", () => {
    expect(
      invitesFromCsv(
        [["Store managers"], [], ["Personalnummer", "Rolle", "E-Mail"], ["7", "Recrutador", "ana@example.test"]],
        ROLES,
        { role: "Rolle", employeeNumber: "Personalnummer" },
      ),
    ).toEqual([row("ana@example.test", "recruiter", "7")]);
  });

  it("takes a list of employee numbers with no addresses", () => {
    expect(read("chapa\n1001\n1002")).toEqual([row("", null, "1001"), row("", null, "1002")]);
  });
});
