import { describe, expect, it } from "vitest";

import { nameFromEmail } from "./sender-name";

describe("nameFromEmail", () => {
  it("reads the name most addresses are made of", () => {
    expect(nameFromEmail("maria.souza@example.test")).toEqual({ firstName: "Maria", lastName: "Souza" });
    expect(nameFromEmail("ana_clara-lima85+vagas@example.test")).toEqual({
      firstName: "Ana",
      lastName: "Clara Lima",
    });
  });

  it("leaves the last name empty when there is only one word", () => {
    expect(nameFromEmail("msouza@example.test")).toEqual({ firstName: "Msouza", lastName: "" });
  });

  it("keeps an address without letters as it is", () => {
    expect(nameFromEmail("51999@example.test")).toEqual({ firstName: "51999", lastName: "" });
  });
});
