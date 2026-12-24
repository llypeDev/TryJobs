import {
  Archive, ArchiveRestore, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ArrowUpRight, BadgeCheck, Ban, BellRing, Bookmark, Briefcase,
  Building2, Calendar, CalendarClock, CalendarPlus, ChartColumn, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, ChevronsUpDown,
  ChevronUp, CircleUserRound, ClipboardCheck, ClipboardList, Clock, Copy, Download, ExternalLink, Eye, EyeOff, FileCheck,
  FileSignature, FileSpreadsheet, FileText, Flag, Globe, HeartHandshake, Hourglass, ImageUp, Inbox, Info, KanbanSquare, Languages, LayoutGrid,
  Link2, List, ListTodo, Lock, Mail, MailCheck, MailOpen, MapPin, MessageSquare, Minus, Monitor, MoreHorizontal, Network, Paperclip, Pause, Pencil, Phone,
  Play, Plug, Plus, RefreshCw, Rocket, RotateCcw, Rss, Scale, Search, SearchX, Send, Server, ShieldAlert, ShieldCheck, SlidersHorizontal,
  Smartphone, Sparkles, Star, Tags, ThumbsDown, ThumbsUp, Trash2, TrendingDown, TrendingUp, TriangleAlert, Undo2, Upload, User, UserPlus, Users,
  Video, Wallet, Webhook, Workflow, X, Zap, type LucideIcon,
} from "lucide-react";

export type IconEntry = { name: string; icon: LucideIcon; meaning: string; words: string };

const entry = (name: string, icon: LucideIcon, meaning: string, words = ""): IconEntry => ({ name, icon, meaning, words });

/**
 * The icons TryJobs uses and what each one stands for. The same idea always
 * gets the same drawing. `words` are other ways people search for it. The test
 * checks that the product really uses every icon listed here.
 */
export const ICONS: Record<string, IconEntry[]> = {
  "Ações": [
    entry("Plus", Plus, "Criar ou incluir", "adicionar novo mais"),
    entry("Pencil", Pencil, "Editar", "lapis alterar mudar"),
    entry("Trash2", Trash2, "Excluir", "lixeira apagar remover"),
    entry("X", X, "Fechar ou tirar", "cancelar remover limpar"),
    entry("Check", Check, "Escolhido ou feito", "certo confirmar ok"),
    entry("Minus", Minus, "Parte escolhida", "menos parcial"),
    entry("Copy", Copy, "Copiar", "duplicar"),
    entry("Search", Search, "Buscar", "procurar lupa pesquisar"),
    entry("SlidersHorizontal", SlidersHorizontal, "Filtrar", "filtro ajuste"),
    entry("Download", Download, "Baixar", "exportar salvar arquivo"),
    entry("Upload", Upload, "Enviar arquivo", "importar subir carregar"),
    entry("ImageUp", ImageUp, "Enviar imagem", "foto logo"),
    entry("Send", Send, "Enviar mensagem", "mandar"),
    entry("RefreshCw", RefreshCw, "Atualizar", "sincronizar recarregar"),
    entry("RotateCcw", RotateCcw, "Recomeçar", "repetir restaurar"),
    entry("Undo2", Undo2, "Desfazer", "voltar"),
    entry("Archive", Archive, "Arquivar", "guardar"),
    entry("ArchiveRestore", ArchiveRestore, "Tirar do arquivo", "desarquivar recuperar"),
    entry("Play", Play, "Iniciar", "executar rodar tocar"),
    entry("Pause", Pause, "Pausar", "parar"),
    entry("MoreHorizontal", MoreHorizontal, "Mais ações", "menu opcoes reticencias"),
  ],
  "Navegação": [
    entry("ArrowLeft", ArrowLeft, "Voltar à tela anterior", "seta esquerda"),
    entry("ArrowRight", ArrowRight, "Seguir", "seta direita avancar continuar"),
    entry("ArrowUp", ArrowUp, "Subir ou enviar à IA", "seta cima ordem"),
    entry("ArrowDown", ArrowDown, "Descer", "seta baixo ordem"),
    entry("ArrowUpRight", ArrowUpRight, "Abrir o registro", "seta ver detalhe"),
    entry("ExternalLink", ExternalLink, "Abrir em outra aba", "link fora site"),
    entry("ChevronDown", ChevronDown, "Abrir lista", "seta seletor expandir"),
    entry("ChevronUp", ChevronUp, "Recolher", "seta fechar"),
    entry("ChevronLeft", ChevronLeft, "Página anterior", "seta"),
    entry("ChevronRight", ChevronRight, "Próxima página ou nível", "seta caminho"),
    entry("ChevronsUpDown", ChevronsUpDown, "Trocar ou ordenar", "seta coluna"),
    entry("List", List, "Ver em lista", "linhas"),
    entry("KanbanSquare", KanbanSquare, "Ver em quadro", "kanban colunas funil"),
    entry("LayoutGrid", LayoutGrid, "Ver em cartões", "grade blocos"),
  ],
  "Pessoas e vagas": [
    entry("User", User, "Pessoa", "candidato usuario"),
    entry("CircleUserRound", CircleUserRound, "Perfil da pessoa", "conta foto"),
    entry("Users", Users, "Equipe ou grupo", "pessoas time candidatos"),
    entry("UserPlus", UserPlus, "Convidar ou incluir pessoa", "novo candidato"),
    entry("Briefcase", Briefcase, "Vaga", "emprego cargo trabalho maleta"),
    entry("Building2", Building2, "Empresa ou unidade", "loja predio"),
    entry("MapPin", MapPin, "Local", "endereco cidade mapa"),
    entry("Network", Network, "Organograma", "estrutura hierarquia chefia"),
    entry("HeartHandshake", HeartHandshake, "Indicação e parceria", "inclusao apoio"),
    entry("FileSignature", FileSignature, "Proposta ou contrato", "assinatura oferta"),
    entry("Wallet", Wallet, "Salário", "dinheiro pagamento"),
    entry("Star", Star, "Avaliação", "nota favorito estrela"),
    entry("ThumbsUp", ThumbsUp, "Parecer favorável", "gostei sim"),
    entry("ThumbsDown", ThumbsDown, "Parecer contrário", "nao gostei"),
    entry("Bookmark", Bookmark, "Guardar para depois", "salvar marcador"),
    entry("Tags", Tags, "Etiquetas", "marcadores categoria"),
  ],
  "Arquivos e tarefas": [
    entry("FileText", FileText, "Currículo ou documento", "arquivo texto pdf"),
    entry("FileCheck", FileCheck, "Documento conferido", "arquivo aprovado"),
    entry("FileSpreadsheet", FileSpreadsheet, "Planilha", "excel csv arquivo"),
    entry("Paperclip", Paperclip, "Anexo", "clipe arquivo"),
    entry("ClipboardList", ClipboardList, "Formulário ou roteiro", "perguntas lista"),
    entry("ClipboardCheck", ClipboardCheck, "Avaliação entregue", "ficha teste"),
    entry("ListTodo", ListTodo, "Tarefas", "pendencias afazeres"),
  ],
  "Conversa e agenda": [
    entry("Mail", Mail, "E-mail", "mensagem carta"),
    entry("MailOpen", MailOpen, "E-mail lido", "aberto"),
    entry("MailCheck", MailCheck, "E-mail confirmado", "verificado"),
    entry("MessageSquare", MessageSquare, "Comentário ou mensagem", "conversa balao"),
    entry("Phone", Phone, "Telefone", "ligar celular"),
    entry("Video", Video, "Chamada de vídeo", "entrevista online camera"),
    entry("Inbox", Inbox, "Caixa de entrada", "recebidos"),
    entry("BellRing", BellRing, "Avisos", "notificacao sino alerta"),
    entry("Calendar", Calendar, "Data ou agenda", "calendario dia"),
    entry("CalendarPlus", CalendarPlus, "Marcar entrevista", "agendar calendario"),
    entry("CalendarClock", CalendarClock, "Compromisso marcado", "horario calendario"),
    entry("Clock", Clock, "Hora ou prazo", "tempo relogio"),
    entry("Hourglass", Hourglass, "Aguardando", "espera ampulheta tempo"),
  ],
  "Situação e segurança": [
    entry("Info", Info, "Explicação", "informacao ajuda"),
    entry("TriangleAlert", TriangleAlert, "Atenção", "aviso alerta cuidado triangulo"),
    entry("Ban", Ban, "Bloqueado", "proibido impedido"),
    entry("BadgeCheck", BadgeCheck, "Verificado", "selo aprovado"),
    entry("CheckCheck", CheckCheck, "Tudo lido", "marcar todos"),
    entry("SearchX", SearchX, "Nada encontrado", "busca vazia"),
    entry("Flag", Flag, "Prioridade", "bandeira marcar"),
    entry("Lock", Lock, "Restrito", "cadeado privado sigilo"),
    entry("Eye", Eye, "Mostrar", "ver olho visivel"),
    entry("EyeOff", EyeOff, "Esconder", "ocultar olho senha"),
    entry("ShieldCheck", ShieldCheck, "Permissão e segurança", "escudo protegido"),
    entry("ShieldAlert", ShieldAlert, "Risco de segurança", "escudo alerta"),
    entry("Scale", Scale, "Regra legal", "lei lgpd balanca justica"),
  ],
  "Sistema": [
    entry("Sparkles", Sparkles, "Inteligência artificial", "ia brilho automatico"),
    entry("Zap", Zap, "Ação automática", "raio rapido gatilho"),
    entry("Workflow", Workflow, "Automação", "fluxo processo"),
    entry("Webhook", Webhook, "Webhook", "integracao evento api"),
    entry("Plug", Plug, "Integração", "conectar tomada"),
    entry("Server", Server, "Servidor", "sistema hospedagem"),
    entry("Globe", Globe, "Página pública", "site internet mundo"),
    entry("Rss", Rss, "Feed de vagas", "divulgacao portal"),
    entry("Link2", Link2, "Endereço para copiar", "link url"),
    entry("Languages", Languages, "Idioma", "lingua traducao"),
    entry("Monitor", Monitor, "Computador", "tela sessao"),
    entry("Smartphone", Smartphone, "Celular", "telefone aplicativo"),
    entry("Rocket", Rocket, "Publicar ou começar", "foguete lancar"),
    entry("ChartColumn", ChartColumn, "Relatório", "grafico barras indicador"),
    entry("TrendingUp", TrendingUp, "Subiu", "alta crescimento grafico"),
    entry("TrendingDown", TrendingDown, "Caiu", "baixa queda grafico"),
  ],
};

const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Every word typed has to match, in any order and without accents. */
export function searchIcons(query: string): [string, IconEntry[]][] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return Object.entries(ICONS)
    .map(([group, entries]): [string, IconEntry[]] => [
      group,
      entries.filter(({ name, meaning, words: others }) => {
        const text = plain(`${name} ${meaning} ${others}`);
        return words.every((word) => text.includes(word));
      }),
    ])
    .filter(([, entries]) => entries.length > 0);
}
