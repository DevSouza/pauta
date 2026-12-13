"use client";

// Vindo de uma notificação (".../discussoes/[id]#post-<id>"): rola até o post, de preferência até a sua menção, e o
// destaca por alguns segundos. A rolagem nativa do "#" não serve aqui: o post só aparece depois que os dados chegam.
import { useEffect } from "react";

const STEP = 100;
const POST_TIMEOUT = 10000;
const MENTION_TIMEOUT = 1500; // a menção só é desenhada depois que a lista de membros chega
const HIGHLIGHT = 4000; // mesma duração da animação em globals.css

export default function useHighlightPost(discussionId) {
    useEffect(() => {
        const id = window.location.hash.slice(1);
        if (!id.startsWith("post-")) return;

        let waited = 0;
        let waitedForMention = 0;
        let post = null;
        let timeout;
        const interval = setInterval(() => {
            waited += STEP;
            post = document.getElementById(id);
            if (!post) {
                if (waited >= POST_TIMEOUT) clearInterval(interval);
                return;
            }
            const mention = post.querySelector("[data-me]");
            waitedForMention += STEP;
            if (!mention && waitedForMention < MENTION_TIMEOUT) return;

            clearInterval(interval);
            const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
            (mention ?? post).scrollIntoView({ behavior, block: mention ? "center" : "start" });
            post.dataset.highlight = "";
            timeout = setTimeout(() => delete post.dataset.highlight, HIGHLIGHT);
        }, STEP);

        return () => {
            clearInterval(interval);
            clearTimeout(timeout);
            delete post?.dataset.highlight;
        };
    }, [discussionId]);
}
