"use client";

import { api } from "lib/api";

// App instalável e notificações push no navegador. O service worker é public/sw.js; o servidor guarda as assinaturas
// em /api/v1/push-subscriptions.

export const PUSH_KEY = "/api/v1/push-subscriptions";
// Quem ativou o push neste navegador. Só essa conta reassina sozinha ao entrar de novo: outra pessoa que entrar no
// mesmo navegador não passa a receber os avisos sem ativar.
const OWNER_STORAGE_KEY = "pauta:push-user";

export function isPushSupported() {
    return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function isStandalone() {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

// iPhone/iPad (inclusive iPad que se apresenta como Mac): lá o push só existe no app adicionado à Tela de Início.
export function isIos() {
    if (typeof navigator === "undefined") return false;
    return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

// Ambiente do navegador para as telas (useSyncExternalStore): suporte a push, iOS, app instalado e permissão. Mesmo
// objeto enquanto nada muda. Avisa quem assina quando a permissão muda por aqui (notifyPushEnv).
let envCache = null;
const envListeners = new Set();

export function readPushEnv() {
    const supported = isPushSupported();
    const next = { supported, ios: isIos(), standalone: isStandalone(), permission: supported ? Notification.permission : "default" };
    if (!envCache || Object.keys(next).some((key) => next[key] !== envCache[key])) envCache = next;
    return envCache;
}

export function subscribePushEnv(listener) {
    envListeners.add(listener);
    return () => envListeners.delete(listener);
}

function notifyPushEnv() {
    envListeners.forEach((listener) => listener());
}

export async function registerServiceWorker() {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
    return navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

function base64UrlToUint8Array(value) {
    const padding = "=".repeat((4 - (value.length % 4)) % 4);
    const raw = window.atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function readyRegistration() {
    await registerServiceWorker();
    return navigator.serviceWorker.ready;
}

export async function getBrowserSubscription() {
    if (!isPushSupported()) return null;
    const registration = await navigator.serviceWorker.getRegistration("/");
    return registration ? registration.pushManager.getSubscription() : null;
}

function readOwner() {
    try {
        return localStorage.getItem(OWNER_STORAGE_KEY);
    } catch {
        return null;
    }
}

function writeOwner(userId) {
    try {
        if (userId) localStorage.setItem(OWNER_STORAGE_KEY, userId);
        else localStorage.removeItem(OWNER_STORAGE_KEY);
    } catch {
        // Armazenamento bloqueado: só perde a reassinatura automática.
    }
}

// Pede permissão (precisa vir de um clique), assina no navegador e grava no servidor.
export async function enablePush({ userId, publicKey }) {
    const permission = await Notification.requestPermission();
    notifyPushEnv();
    if (permission !== "granted") return permission;

    const registration = await readyRegistration();
    const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToUint8Array(publicKey) }));

    await api(PUSH_KEY, { method: "POST", body: subscription.toJSON() });
    writeOwner(userId);
    return permission;
}

// Para de receber neste aparelho: apaga no servidor e cancela a assinatura do navegador.
export async function disablePush() {
    writeOwner(null);
    const subscription = await getBrowserSubscription();
    if (!subscription) return;
    try {
        await api(PUSH_KEY, { method: "DELETE", body: { endpoint: subscription.endpoint } });
    } finally {
        await subscription.unsubscribe().catch(() => {});
    }
}

// Ao abrir o app: se esta conta ativou o push aqui, regrava a assinatura na sessão atual (ela some do servidor quando a
// sessão termina, e o navegador pode trocar o endpoint).
export async function syncPush(userId) {
    if (!isPushSupported() || Notification.permission !== "granted" || readOwner() !== userId) return;
    const subscription = await getBrowserSubscription();
    if (subscription) await api(PUSH_KEY, { method: "POST", body: subscription.toJSON() });
}

// Ao sair da conta: este navegador deixa de receber os avisos dela.
export async function forgetPushOnLogout() {
    if (!isPushSupported()) return;
    writeOwner(null);
    const subscription = await getBrowserSubscription();
    await subscription?.unsubscribe().catch(() => {});
}

// Convite de instalação do Chrome/Edge/Android (`beforeinstallprompt`), guardado para um botão "Instalar" usar depois.
let installPrompt = null;
const installListeners = new Set();

export function captureInstallPrompt() {
    if (typeof window === "undefined") return () => {};
    const onPrompt = (event) => {
        event.preventDefault();
        installPrompt = event;
        installListeners.forEach((listener) => listener());
    };
    const onInstalled = () => {
        installPrompt = null;
        installListeners.forEach((listener) => listener());
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
        window.removeEventListener("beforeinstallprompt", onPrompt);
        window.removeEventListener("appinstalled", onInstalled);
    };
}

export function subscribeInstallPrompt(listener) {
    installListeners.add(listener);
    return () => installListeners.delete(listener);
}

export function canPromptInstall() {
    return installPrompt !== null;
}

export async function promptInstall() {
    if (!installPrompt) return "unavailable";
    const prompt = installPrompt;
    installPrompt = null;
    installListeners.forEach((listener) => listener());
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    return outcome;
}
