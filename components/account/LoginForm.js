"use client";

import { Button, Flash, FormControl, TextInput } from "@primer/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSWRConfig } from "swr";
import AuthCard from "components/layout/AuthCard";
import FormError from "components/ui/FormError";
import { USER_KEY } from "hooks/useUser";
import { api } from "lib/api";
import { safeNext, withNext } from "lib/safeNext";

// Avisos que outras telas mandam para o login via `?aviso=`.
const NOTICES = {
    "conta-desativada": {
        variant: "default",
        text: "Sua conta foi desativada. Para reativar, é só entrar de novo com seu e-mail e senha em até 30 dias.",
    },
    "senha-alterada": { variant: "success", text: "Senha criada. Entre com a nova senha." },
    "email-confirmado": { variant: "success", text: "E-mail confirmado. Agora é só entrar." },
};

function formatDate(value) {
    if (!value) return null;
    return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(new Date(value));
}

export default function LoginForm({ next, notice }) {
    const router = useRouter();
    const { mutate } = useSWRConfig();
    const [login, setLogin] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [unverified, setUnverified] = useState(false);
    const [resendState, setResendState] = useState(null);
    const [deactivatedUntil, setDeactivatedUntil] = useState(null);

    const noticeInfo = NOTICES[notice];

    async function signIn({ reactivate = false } = {}) {
        setLoading(true);
        setError(null);
        setUnverified(false);
        setResendState(null);

        try {
            const result = await api("/api/v1/sessions", {
                method: "POST",
                body: { login, password, ...(reactivate ? { reactivate: true } : {}) },
            });
            await mutate(USER_KEY, result.user, { revalidate: false });
            router.replace(safeNext(next));
            router.refresh();
        } catch (err) {
            if (err.name === "EmailNotVerifiedError") {
                setUnverified(true);
            } else if (err.name === "AccountDeactivatedError") {
                setDeactivatedUntil(err.body?.reactivation_deadline ?? true);
            } else {
                setError(err);
            }
            setLoading(false);
        }
    }

    async function resendVerification() {
        setResendState("sending");
        try {
            await api("/api/v1/email-verifications", { method: "POST", body: { login, next: safeNext(next, null) ?? undefined } });
            setResendState("sent");
        } catch (err) {
            setResendState(null);
            setError(err);
        }
    }

    return (
        <AuthCard
            title="Entrar no Pauta"
            description="Use seu e-mail ou username."
            footer={
                <>
                    Ainda não tem conta? <Link href={withNext("/cadastro", next)}>Criar conta</Link>
                </>
            }
        >
            {noticeInfo && !error && !unverified && !deactivatedUntil && (
                <Flash variant={noticeInfo.variant} role="status">
                    {noticeInfo.text}
                </Flash>
            )}

            {deactivatedUntil ? (
                <div className="flex flex-col gap-4">
                    <Flash variant="warning" role="alert">
                        <p className="font-semibold">Esta conta está desativada.</p>
                        <p className="mt-0.5 text-sm">
                            {typeof deactivatedUntil === "string"
                                ? `Você pode reativá-la até ${formatDate(deactivatedUntil)}. Ao reativar, você volta para os seus grupos.`
                                : "Ao reativar, você volta para os seus grupos."}
                        </p>
                    </Flash>
                    <FormError error={error} />
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <Button variant="primary" block loading={loading} onClick={() => signIn({ reactivate: true })}>
                            Reativar conta e entrar
                        </Button>
                        <Button
                            block
                            disabled={loading}
                            onClick={() => {
                                setDeactivatedUntil(null);
                                setPassword("");
                            }}
                        >
                            Voltar
                        </Button>
                    </div>
                </div>
            ) : (
                <form
                    className="flex flex-col gap-4"
                    onSubmit={(event) => {
                        event.preventDefault();
                        signIn();
                    }}
                >
                    {unverified && (
                        <Flash variant="warning" role="alert">
                            <p className="font-semibold">Confirme seu e-mail antes de entrar.</p>
                            <p className="mt-0.5 text-sm">
                                {resendState === "sent"
                                    ? "Enviamos um novo link. Confira sua caixa de entrada e o spam."
                                    : "Abra o link que enviamos no cadastro. Não encontrou?"}
                            </p>
                            {resendState !== "sent" && (
                                <Button size="small" className="mt-2" loading={resendState === "sending"} onClick={resendVerification}>
                                    Enviar novo link
                                </Button>
                            )}
                        </Flash>
                    )}
                    <FormError error={error} />

                    <FormControl required>
                        <FormControl.Label>E-mail ou username</FormControl.Label>
                        <TextInput
                            block
                            name="login"
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={login}
                            onChange={(event) => setLogin(event.target.value)}
                        />
                    </FormControl>

                    <FormControl required>
                        <FormControl.Label>Senha</FormControl.Label>
                        <TextInput
                            block
                            type="password"
                            name="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                        />
                    </FormControl>

                    <div className="flex justify-end">
                        <Link href="/recuperar-senha" className="text-sm font-medium text-accent hover:underline">
                            Esqueci minha senha
                        </Link>
                    </div>

                    <Button type="submit" variant="primary" block loading={loading} disabled={!login.trim() || !password}>
                        Entrar
                    </Button>
                </form>
            )}
        </AuthCard>
    );
}
