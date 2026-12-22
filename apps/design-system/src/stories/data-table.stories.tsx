import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Archive, MoreHorizontal, Send } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  BulkAction,
  BulkActionBar,
  DataTableCard,
  DataTableRow,
  FILTER_ALL,
  FilterBar,
  FilterChip,
  FilterCountButton,
  SearchPill,
  ToggleChip,
  TotalLine,
  columnPriority,
  dataTable,
  dataTd,
  dataTh,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusPill } from "@/components/ui/status-pill";
import { UserAvatar } from "@/components/ui/UserAvatar";

import { candidates } from "./sample-data";

const meta = {
  title: "Componentes/Dados/Tabela",
  component: DataTableCard,
  subcomponents: { FilterBar, SearchPill, FilterChip, ToggleChip, FilterCountButton, TotalLine, DataTableRow, BulkActionBar },
  parameters: {
    layout: "padded",
    docs: {
      story: { inline: false, height: "520px" },
      description: {
        component:
          "Um cartão com filtros, total e linhas. Cabeçalho de 40 px e linhas de 56, ou 64 com foto. O filtro ativo ganha borda preta. A linha selecionada fica verde bem clara e faz surgir a barra de ações em lote. `columnPriority` esconde as colunas secundárias em telas estreitas.",
      },
    },
  },
  args: { children: null },
} satisfies Meta<typeof DataTableCard>;

export default meta;
type Story = StoryObj<typeof meta>;

function CandidateTable({ initialSearch = "", initialSelected = [] }: { initialSearch?: string; initialSelected?: string[] }) {
  const [search, setSearch] = useState(initialSearch);
  const [role, setRole] = useState(FILTER_ALL);
  const [recent, setRecent] = useState(false);
  const [selected, setSelected] = useState(initialSelected);

  const rows = candidates.filter(
    (candidate) =>
      candidate.name.toLowerCase().includes(search.trim().toLowerCase()) &&
      (role === FILTER_ALL || candidate.role === role) &&
      (!recent || candidate.days <= 3),
  );
  const clear = () => {
    setSearch("");
    setRole(FILTER_ALL);
    setRecent(false);
  };
  const toggle = (id: string) => setSelected((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  return (
    <>
      <DataTableCard>
        <FilterBar>
          <SearchPill value={search} onChange={setSearch} placeholder="Buscar por nome" label="Buscar candidatos" />
          <FilterChip label="Vaga" value={role} onChange={setRole} options={[...new Set(candidates.map((candidate) => candidate.role))]} />
          <ToggleChip pressed={recent} onPressedChange={setRecent}>Últimos 3 dias</ToggleChip>
          <FilterCountButton count={Number(search !== "") + Number(role !== FILTER_ALL) + Number(recent)} onClear={clear} />
        </FilterBar>
        <TotalLine total={rows.length} noun="candidato" pluralNoun="candidatos" />
        {rows.length === 0 ? (
          <EmptyState
            compact
            variant="filtered"
            title="Nenhum candidato com esses filtros"
            description="Mude a busca ou limpe os filtros para ver todos."
            action={<Button variant="outline" size="sm" onClick={clear}>Limpar filtros</Button>}
          />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Candidatos">
            <table className={dataTable}>
              <thead>
                <tr>
                  <th className={dataTh}><span className="sr-only">Selecionar</span></th>
                  <th className={dataTh}>Nome</th>
                  <th className={dataTh}>Etapa</th>
                  <th className={`${dataTh} ${columnPriority.md}`}>Cidade</th>
                  <th className={`${dataTh} text-right`}>Dias na etapa</th>
                  <th className={dataTh}><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((candidate) => (
                  <DataTableRow key={candidate.id} selected={selected.includes(candidate.id)} className="h-16">
                    <td className={`${dataTd} w-10`}>
                      <Checkbox
                        checked={selected.includes(candidate.id)}
                        onCheckedChange={() => toggle(candidate.id)}
                        aria-label={`Selecionar ${candidate.name}`}
                      />
                    </td>
                    <td className={dataTd}>
                      <span className="flex items-center gap-3">
                        <UserAvatar name={candidate.name} />
                        <span>
                          <span className="block font-medium text-near-ink">{candidate.name}</span>
                          <span className="block text-small text-soft-ink">{candidate.role}</span>
                        </span>
                      </span>
                    </td>
                    <td className={dataTd}><StatusPill tone={candidate.tone}>{candidate.stage}</StatusPill></td>
                    <td className={`${dataTd} ${columnPriority.md} text-soft-ink`}>{candidate.city}</td>
                    <td className={`${dataTd} text-right tabular-nums`}>{candidate.days}</td>
                    <td className={`${dataTd} w-12`}>
                      <Button variant="ghost" size="icon-sm" aria-label={`Ações de ${candidate.name}`}><MoreHorizontal /></Button>
                    </td>
                  </DataTableRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DataTableCard>
      <BulkActionBar count={selected.length} onClear={() => setSelected([])}>
        <BulkAction><Send /> Enviar mensagem</BulkAction>
        <BulkAction><Archive /> Arquivar</BulkAction>
      </BulkActionBar>
    </>
  );
}

export const Lista: Story = { render: () => <CandidateTable /> };
export const ComSelecao: Story = { name: "Com seleção", render: () => <CandidateTable initialSelected={["1", "3"]} /> };
export const SemResultado: Story = { name: "Sem resultado", render: () => <CandidateTable initialSearch="xyz" /> };
