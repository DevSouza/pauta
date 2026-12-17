"use client";

import { ScreenNormalIcon, ZoomInIcon, ZoomOutIcon } from "@primer/octicons-react";
import { Dialog, IconButton } from "@primer/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fitView, MAX_SCALE, MIN_SCALE, wheelFactor, zoomAt } from "lib/diagramZoom";

// Diagrama Mermaid em tela cheia, com zoom e arraste:
//   roda do mouse / pinça do trackpad → zoom no ponto do cursor
//   arrastar (mouse ou um dedo) → mover · dois dedos → zoom
//   teclado: + e − zoom, 0 ajusta à tela, setas movem
//
// `svg` é o mesmo SVG já sanitizado do diagrama na página; `svgId` é o id que o Mermaid deu a ele. O id é trocado
// na cópia: o CSS e as setas (markers) do SVG apontam para ele, e dois elementos com o mesmo id quebrariam as setas.

const BUTTON_STEP = 1.25;
const PAN_STEP = 60;

function naturalSize(svg) {
    const box = svg.viewBox?.baseVal;
    if (box?.width && box?.height) return { width: box.width, height: box.height };
    const rect = svg.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
}

export default function MermaidZoomDialog({ svg, svgId, onClose, returnFocusRef }) {
    const zoomSvg = svgId ? svg.replaceAll(svgId, `${svgId}-zoom`) : svg;

    return (
        <Dialog
            title="Diagrama"
            onClose={onClose}
            returnFocusRef={returnFocusRef}
            width="calc(100vw - 64px)"
            position={{ narrow: "fullscreen", regular: "center" }}
            // Em telas largas ocupa quase a tela toda; nas estreitas o Primer já abre em tela cheia.
            className="md:h-[calc(100dvh-64px)]!"
            renderBody={() => <ZoomViewer svg={zoomSvg} />}
        />
    );
}

function ZoomViewer({ svg }) {
    const areaRef = useRef(null);
    const contentRef = useRef(null);
    const sizeRef = useRef(null);
    const pointers = useRef(new Map());
    const gesture = useRef(null);
    const [view, setView] = useState({ scale: 1, x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);

    const fit = useCallback(() => {
        const area = areaRef.current;
        if (!area || !sizeRef.current) return;
        setView(fitView({ ...sizeRef.current, areaWidth: area.clientWidth, areaHeight: area.clientHeight }));
    }, []);

    // O Mermaid desenha o SVG com largura 100% e `max-width`: aqui ele volta ao tamanho natural, e o zoom faz o resto.
    useLayoutEffect(() => {
        const element = contentRef.current?.querySelector("svg");
        if (!element) return;
        const size = naturalSize(element);
        element.style.maxWidth = "none";
        element.setAttribute("width", String(size.width));
        element.setAttribute("height", String(size.height));
        sizeRef.current = size;
        fit();
    }, [svg, fit]);

    const zoomBy = useCallback((factor, origin) => {
        const area = areaRef.current;
        if (!area) return;
        const x = origin?.x ?? area.clientWidth / 2;
        const y = origin?.y ?? area.clientHeight / 2;
        setView((current) => zoomAt(current, factor, x, y));
    }, []);

    // A roda precisa de um ouvinte não passivo para impedir a rolagem da página (o onWheel do React é passivo).
    useEffect(() => {
        const area = areaRef.current;
        if (!area) return;
        function onWheel(event) {
            event.preventDefault();
            const rect = area.getBoundingClientRect();
            zoomBy(wheelFactor(event.deltaY, event.deltaMode), { x: event.clientX - rect.left, y: event.clientY - rect.top });
        }
        area.addEventListener("wheel", onWheel, { passive: false });
        return () => area.removeEventListener("wheel", onWheel);
    }, [zoomBy]);

    function localPoint(event) {
        const rect = areaRef.current.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    // Guarda o estado do gesto no começo (um ponteiro: arraste; dois: pinça) e calcula a vista a partir dele.
    function startGesture(currentView) {
        const points = [...pointers.current.values()];
        if (points.length === 1) {
            gesture.current = { type: "pan", start: points[0], view: currentView };
        } else if (points.length >= 2) {
            const [a, b] = points;
            gesture.current = {
                type: "pinch",
                distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
                center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
                view: currentView,
            };
        } else {
            gesture.current = null;
        }
    }

    function onPointerDown(event) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, localPoint(event));
        startGesture(view);
        setDragging(true);
    }

    function onPointerMove(event) {
        if (!pointers.current.has(event.pointerId)) return;
        pointers.current.set(event.pointerId, localPoint(event));
        const current = gesture.current;
        if (!current) return;
        const points = [...pointers.current.values()];
        if (current.type === "pan") {
            const point = points[0];
            setView({ ...current.view, x: current.view.x + point.x - current.start.x, y: current.view.y + point.y - current.start.y });
        } else if (points.length >= 2) {
            const [a, b] = points;
            const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            const zoomed = zoomAt(current.view, Math.hypot(a.x - b.x, a.y - b.y) / current.distance, current.center.x, current.center.y);
            setView({ ...zoomed, x: zoomed.x + center.x - current.center.x, y: zoomed.y + center.y - current.center.y });
        }
    }

    function onPointerUp(event) {
        if (!pointers.current.delete(event.pointerId)) return;
        startGesture(view);
        if (pointers.current.size === 0) setDragging(false);
    }

    function onKeyDown(event) {
        const pan = { ArrowLeft: [PAN_STEP, 0], ArrowRight: [-PAN_STEP, 0], ArrowUp: [0, PAN_STEP], ArrowDown: [0, -PAN_STEP] }[event.key];
        if (event.key === "+" || event.key === "=") zoomBy(BUTTON_STEP);
        else if (event.key === "-" || event.key === "_") zoomBy(1 / BUTTON_STEP);
        else if (event.key === "0") fit();
        else if (pan) setView((current) => ({ ...current, x: current.x + pan[0], y: current.y + pan[1] }));
        else return;
        event.preventDefault();
    }

    return (
        <div className="relative h-full min-h-64 overflow-hidden bg-bg">
            <div
                ref={areaRef}
                tabIndex={0}
                role="img"
                aria-label="Diagrama ampliado. Use + e − para o zoom, 0 para ajustar à tela e as setas para mover."
                className={`absolute inset-0 touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-inset ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={onKeyDown}
                onDoubleClick={(event) => zoomBy(2, localPoint(event))}
            >
                <div
                    ref={contentRef}
                    className="absolute top-0 left-0 origin-top-left [&_svg]:block"
                    style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
                    // SVG produzido pelo Mermaid em securityLevel "strict" (sanitizado pelo DOMPurify interno).
                    dangerouslySetInnerHTML={{ __html: svg }}
                />
            </div>

            <div className="absolute right-3 bottom-3 flex items-center gap-1 rounded-lg border border-border bg-surface p-1 shadow-sm">
                <IconButton
                    icon={ZoomOutIcon}
                    variant="invisible"
                    size="small"
                    aria-label="Diminuir zoom"
                    disabled={view.scale <= MIN_SCALE}
                    onClick={() => zoomBy(1 / BUTTON_STEP)}
                />
                <span className="w-12 text-center text-[12px] text-muted tabular-nums" aria-live="polite">
                    {Math.round(view.scale * 100)}%
                </span>
                <IconButton
                    icon={ZoomInIcon}
                    variant="invisible"
                    size="small"
                    aria-label="Aumentar zoom"
                    disabled={view.scale >= MAX_SCALE}
                    onClick={() => zoomBy(BUTTON_STEP)}
                />
                <IconButton icon={ScreenNormalIcon} variant="invisible" size="small" aria-label="Ajustar à tela" onClick={fit} />
            </div>
        </div>
    );
}
