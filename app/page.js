import BrandLogo from "components/layout/BrandLogo";
import ColorModeToggle from "components/layout/ColorModeToggle";
import AuthActions from "components/landing/AuthActions";
import DiscussionDemo from "components/landing/DiscussionDemo";
import {
    CalendarIcon,
    ChatIcon,
    CheckCircleIcon,
    CheckIcon,
    FlowIcon,
    LayersIcon,
    LockIcon,
    PencilIcon,
    PhoneIcon,
    SearchIcon,
    UserQuestionIcon,
} from "components/landing/icons";

// Landing page do Pauta (versão React do landing-page.html). Todo o conteúdo descreve o que está na proposta do
// projeto -- sem números de usuários, depoimentos ou logos inventados.

const NAV = [
    { href: "#problema", label: "Problema" },
    { href: "#como-funciona", label: "Como funciona" },
    { href: "#papeis", label: "Papéis" },
    { href: "#ia", label: "IA via MCP" },
];

const HERO_FACTS = ["Grupos privados", "Markdown + Mermaid", "Sua IA lê e escreve via MCP", "Claro e escuro"];

const PAINS = [
    {
        icon: ChatIcon,
        title: "Decisões perdidas em chats",
        description: "A conversa importante some entre figurinhas e avisos no Slack, no WhatsApp ou no Teams.",
    },
    {
        icon: CalendarIcon,
        title: "Reuniões sem registro",
        description: "Uma semana depois, cada pessoa lembra de uma versão diferente do que ficou combinado.",
    },
    {
        icon: LayersIcon,
        title: "Contexto espalhado",
        description: "O motivo de uma decisão fica dividido entre e-mail, documento, quadro de tarefas e chat.",
    },
    {
        icon: UserQuestionIcon,
        title: "Assunto sem dono",
        description: "Todo mundo concorda que precisa resolver, mas ninguém fica encarregado de levar até o fim.",
    },
];

const STEPS = [
    {
        title: "Crie um grupo",
        description: "Cada time, cliente ou projeto ganha um grupo privado. Quem cria o grupo vira Administrador.",
    },
    {
        title: "Convide por e-mail",
        description: "Escolha o papel de cada pessoa ao convidar. O convite vale por 7 dias e funciona até para quem ainda não tem conta.",
    },
    {
        title: "Abra a discussão",
        description: (
            <>
                Escreva em Markdown, desenhe fluxos com blocos <Code>mermaid</Code> e atribua quem vai conduzir.
            </>
        ),
    },
    {
        title: "Comente e feche",
        description: "O time comenta até chegar a uma decisão. Fechada, a discussão fica somente leitura como registro.",
    },
];

const ROLES = [
    { name: "Leitor", description: "acompanha as discussões." },
    { name: "Comentarista", description: "participa e pode ser atribuído." },
    { name: "Escritor", description: "abre discussões e cuida das próprias." },
    { name: "Administrador", description: "gerencia membros, convites e o grupo." },
];

// true = sim, false = não, string = permitido com condição.
const PERMISSIONS = [
    { action: "Ler discussões", values: [true, true, true, true] },
    { action: "Comentar", values: [false, true, true, true] },
    { action: "Ser atribuído", values: [false, true, true, true] },
    { action: "Criar discussão", values: [false, false, true, true] },
    { action: "Fechar e reabrir", values: [false, "se atribuído", "se autor ou atribuído", true] },
    { action: "Editar discussão de outros", values: [false, false, false, true] },
    { action: "Convidar e gerenciar membros", values: [false, false, false, true] },
    { action: "Arquivar ou excluir o grupo", values: [false, false, false, true] },
];

const FEATURES = [
    {
        icon: CheckCircleIcon,
        title: "A discussão é a tarefa",
        description: 'Status aberta ou fechada e as pessoas atribuídas a cada discussão. Filtre por "sem atribuição" e veja o que está parado.',
    },
    {
        icon: FlowIcon,
        title: "Diagramas no próprio texto",
        description: (
            <>
                Fluxos e sequências em <Code>mermaid</Code>, escritos no Markdown da discussão ou do comentário. Sem ferramenta externa.
            </>
        ),
    },
    {
        icon: LockIcon,
        title: "Grupos sempre privados",
        description: "Só membros ativos acessam o conteúdo. Convites só podem ser aceitos pela conta do e-mail convidado.",
    },
    {
        icon: PhoneIcon,
        title: "No celular, claro ou escuro",
        description: "Toda tela funciona bem no celular, nos temas claro e escuro.",
    },
];

// Conector MCP (RF-IA-01/02): o que cada permissão libera, igual às ferramentas de models/mcpServer.js.
const MCP_ACCESS = [
    {
        icon: SearchIcon,
        title: "Leitura",
        badge: "Sempre incluída",
        items: [
            "Lista seus grupos, os membros e as tags de cada um",
            "Busca discussões por texto ou número e filtra por status e tag",
            "Lê o conteúdo e os comentários de cada discussão",
        ],
        prompt: "O que ficou decidido sobre reembolsos? Cite as discussões.",
    },
    {
        icon: PencilIcon,
        title: "Escrita",
        badge: "Só se você permitir",
        items: [
            "Cria discussões, já publicadas ou como rascunho para você revisar",
            "Organiza discussões com tags, datas e pessoas atribuídas",
            "Comenta e responde em discussões abertas",
            "Edita apenas as discussões e os comentários que são seus",
        ],
        prompt: "Transforme estas notas da reunião em um rascunho de discussão no grupo Financeiro.",
    },
];

const MCP_STEPS = [
    { title: "Copie a URL", description: "Ela fica em Conta > Conexões." },
    { title: "Adicione na sua IA", description: "No Claude, no Claude Code ou em outro aplicativo com suporte a servidor MCP remoto." },
    { title: "Autorize o acesso", description: "Na tela do Pauta, você escolhe se a IA só lê ou também escreve." },
];

export default function HomePage() {
    return (
        <>
            <SiteHeader />
            <main>
                <Hero />
                <Problem />
                <HowItWorks />
                <Roles />
                <Features />
                <AiConnector />
            </main>
            <SiteFooter />
        </>
    );
}

function Container({ className = "", children }) {
    return <div className={`mx-auto w-full max-w-6xl px-5 ${className}`}>{children}</div>;
}

function Code({ children }) {
    return <code className="rounded-md border border-border bg-surface-2 px-1.5 py-px font-mono text-[0.85em] text-fg-soft">{children}</code>;
}

function SectionHead({ eyebrow, title, description, className = "max-w-2xl" }) {
    return (
        <div className={`flex flex-col gap-3 ${className}`}>
            <span className="eyebrow text-accent">{eyebrow}</span>
            <h2 className="text-3xl leading-[1.12] font-bold text-balance sm:text-4xl">{title}</h2>
            {description && <p className="text-[17px] text-muted">{description}</p>}
        </div>
    );
}

function IconTile({ icon: Icon }) {
    return (
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent ring-1 ring-accent/20 ring-inset">
            <Icon className="size-5.5" />
        </span>
    );
}

function SiteHeader() {
    return (
        <header>
            <Container className="flex items-center justify-between gap-4 py-4">
                <a href="#topo" className="group" aria-label="Pauta, início">
                    <BrandLogo />
                </a>
                <nav aria-label="Seções" className="hidden gap-7 md:flex">
                    {NAV.map((item) => (
                        <a key={item.href} href={item.href} className="text-[15px] font-medium text-muted transition hover:text-fg">
                            {item.label}
                        </a>
                    ))}
                </nav>
                <div className="flex items-center gap-1 sm:gap-2">
                    <ColorModeToggle />
                    <AuthActions variant="header" />
                </div>
            </Container>
        </header>
    );
}

function Hero() {
    return (
        <section id="topo" className="relative isolate overflow-hidden">
            <div aria-hidden="true" className="auth-backdrop" />
            <Container className="grid gap-12 pt-10 pb-18 lg:grid-cols-[5fr_6fr] lg:items-center lg:gap-14 lg:pt-16 lg:pb-26">
                <div className="flex min-w-0 flex-col items-start gap-6">
                    <h1 className="enter text-4xl leading-[1.04] tracking-[-0.035em] text-balance sm:text-5xl xl:text-6xl" style={{ "--d": "60ms" }}>
                        Toda decisão do time, registrada e <span className="text-accent">com dono</span>.
                    </h1>
                    <p className="enter max-w-xl text-lg text-muted" style={{ "--d": "120ms" }}>
                        O Pauta reúne a discussão, os diagramas e a decisão final no mesmo lugar. Cada discussão tem status e pessoas atribuídas,
                        então o assunto não se perde no chat.
                    </p>
                    <div className="enter flex flex-wrap gap-3" style={{ "--d": "180ms" }}>
                        <AuthActions variant="hero" />
                    </div>
                    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
                        {HERO_FACTS.map((fact) => (
                            <li key={fact} className="flex items-center gap-2">
                                <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                                {fact}
                            </li>
                        ))}
                    </ul>
                </div>
                <DiscussionDemo />
            </Container>
        </section>
    );
}

function Problem() {
    return (
        <section id="problema" className="border-y border-border bg-surface-2">
            <Container className="flex flex-col gap-10 py-20">
                <SectionHead
                    eyebrow="O problema"
                    title="Decidir é fácil. Difícil é lembrar o que foi decidido."
                    description="Times de produto, negócios, agências e desenvolvimento esbarram nas mesmas falhas."
                />
                <div className="grid gap-4 md:grid-cols-2">
                    {PAINS.map(({ icon, title, description }) => (
                        <div key={title} className="card flex gap-4 p-5.5">
                            <IconTile icon={icon} />
                            <div className="flex flex-col gap-1.5">
                                <h3 className="text-[17px] leading-snug">{title}</h3>
                                <p className="text-[15px] text-muted">{description}</p>
                            </div>
                        </div>
                    ))}
                </div>
                <p className="max-w-3xl font-display text-xl leading-snug font-semibold tracking-tight text-balance sm:text-2xl">
                    No Pauta, cada assunto vira uma discussão com <span className="text-accent">status, pessoas atribuídas e histórico</span>, dentro
                    de um grupo privado do time.
                </p>
            </Container>
        </section>
    );
}

function HowItWorks() {
    return (
        <section id="como-funciona">
            <Container className="flex flex-col gap-10 py-20">
                <SectionHead eyebrow="Como funciona" title="Do convite à decisão fechada" />
                <ol className="grid gap-7 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
                    {STEPS.map((step, index) => (
                        <li key={step.title} className="flex flex-col gap-2.5">
                            <span className="grid size-8.5 place-items-center rounded-full bg-brand font-mono text-[15px] font-semibold text-white">
                                {index + 1}
                            </span>
                            <h3 className="text-[17px]">{step.title}</h3>
                            <p className="text-[15px] text-muted">{step.description}</p>
                        </li>
                    ))}
                </ol>
            </Container>
        </section>
    );
}

function PermissionCell({ value }) {
    if (value === true) {
        return (
            <span className="inline-grid size-5.5 place-items-center rounded-full bg-emerald-600/14 text-emerald-700 dark:bg-emerald-400/14 dark:text-emerald-400">
                <CheckIcon className="size-3.5" />
                <span className="sr-only">Sim</span>
            </span>
        );
    }
    if (value === false) {
        return (
            <span className="font-semibold text-border-strong">
                <span aria-hidden="true">–</span>
                <span className="sr-only">Não</span>
            </span>
        );
    }
    return <span className="rounded-full bg-accent/10 px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-accent">{value}</span>;
}

function Roles() {
    return (
        <section id="papeis" className="border-y border-border bg-surface-2">
            <Container className="grid items-start gap-8 py-20 lg:grid-cols-[4fr_7fr] lg:gap-14">
                <div className="flex flex-col gap-4">
                    <SectionHead
                        eyebrow="Papéis por grupo"
                        title="Cada pessoa vê e faz só o que deve"
                        description="Os papéis são cumulativos e valem por grupo. A mesma pessoa pode ser Administradora em um grupo e Leitora em outro."
                        className=""
                    />
                    <ul className="flex flex-col gap-3 text-[15px] text-muted">
                        {ROLES.map((role) => (
                            <li key={role.name}>
                                <strong className="font-semibold text-fg">{role.name}</strong>: {role.description}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-surface">
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[540px] border-collapse text-sm">
                            <thead>
                                <tr className="bg-surface-2 text-[11px] font-semibold tracking-[0.06em] text-muted uppercase">
                                    <th scope="col" className="px-3.5 py-3 text-left">
                                        Ação
                                    </th>
                                    {["Leitor", "Comentarista", "Escritor", "Admin"].map((role) => (
                                        <th key={role} scope="col" className="px-3.5 py-3 text-center">
                                            {role}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {PERMISSIONS.map((row) => (
                                    <tr key={row.action} className="border-t border-border transition hover:bg-fg/3">
                                        <th scope="row" className="px-3.5 py-3 text-left font-medium text-fg-soft">
                                            {row.action}
                                        </th>
                                        {row.values.map((value, i) => (
                                            <td key={i} className="px-3.5 py-3 text-center">
                                                <PermissionCell value={value} />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <p className="border-t border-border px-3.5 py-3 text-[13px] text-muted">
                        Quem sai do grupo perde o acesso, mas o que escreveu continua lá.
                    </p>
                </div>
            </Container>
        </section>
    );
}

function Features() {
    return (
        <section id="recursos">
            <Container className="flex flex-col gap-10 py-20">
                <SectionHead
                    eyebrow="Por que o Pauta"
                    title="Feito só para registrar decisões"
                    description="Sem virar mais uma wiki genérica. Cada recurso existe para que a decisão fique clara e encontrável."
                />
                <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
                    {FEATURES.map(({ icon, title, description }) => (
                        <div key={title} className="flex gap-4">
                            <IconTile icon={icon} />
                            <div className="flex flex-col gap-1.5">
                                <h3 className="text-[17px]">{title}</h3>
                                <p className="text-[15px] text-muted">{description}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </Container>
        </section>
    );
}

function AiConnector() {
    return (
        <section id="ia" className="border-t border-border bg-surface-2">
            <Container className="flex flex-col gap-10 py-20">
                <SectionHead
                    eyebrow="Conector MCP"
                    title="Sua IA lê e escreve as discussões"
                    description="Ligue ao Pauta o assistente que você já usa. Ele consulta o histórico de decisões e ajuda a registrar as próximas, sem copiar e colar."
                />

                <div className="grid gap-4 md:grid-cols-2">
                    {MCP_ACCESS.map(({ icon, title, badge, items, prompt }) => (
                        <div key={title} className="card flex flex-col gap-5 p-5.5">
                            <div className="flex items-center gap-4">
                                <IconTile icon={icon} />
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                    <h3 className="text-xl">{title}</h3>
                                    <span className="rounded-full bg-accent/10 px-2.5 py-1 text-[11px] font-semibold text-accent">{badge}</span>
                                </div>
                            </div>
                            <ul className="flex flex-col gap-2.5 text-[15px] text-muted">
                                {items.map((item) => (
                                    <li key={item} className="flex gap-2.5">
                                        <CheckIcon className="mt-1 size-3.5 shrink-0 text-accent" />
                                        {item}
                                    </li>
                                ))}
                            </ul>
                            <figure className="mt-auto rounded-xl border border-border bg-bg px-4 py-3">
                                <figcaption className="eyebrow">Exemplo de pedido</figcaption>
                                <blockquote className="mt-1.5 text-sm text-fg-soft">“{prompt}”</blockquote>
                            </figure>
                        </div>
                    ))}
                </div>

                <ol className="grid gap-7 md:grid-cols-3 md:gap-6">
                    {MCP_STEPS.map((step, index) => (
                        <li key={step.title} className="flex gap-3.5">
                            <span className="grid size-8.5 shrink-0 place-items-center rounded-full bg-brand font-mono text-[15px] font-semibold text-white">
                                {index + 1}
                            </span>
                            <div className="flex flex-col gap-1">
                                <h3 className="text-[17px]">{step.title}</h3>
                                <p className="text-[15px] text-muted">{step.description}</p>
                            </div>
                        </li>
                    ))}
                </ol>

                <p className="flex max-w-3xl gap-3 text-sm text-muted">
                    <LockIcon className="size-5 shrink-0 text-accent" />
                    <span>
                        A IA age em seu nome, com o seu papel em cada grupo, e nunca exclui nada. O que ela ler é enviado ao serviço de IA que você
                        escolheu. Desconecte quando quiser em Conta &gt; Conexões.
                    </span>
                </p>
            </Container>
        </section>
    );
}

function SiteFooter() {
    return (
        <footer className="border-t border-border">
            <Container className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-7 text-sm text-muted">
                <span>Pauta</span>
                <span>
                    Um projeto de{" "}
                    <a href="https://devsouza.com.br" className="font-medium text-accent underline-offset-4 hover:underline">
                        devsouza.com.br
                    </a>
                </span>
            </Container>
        </footer>
    );
}
