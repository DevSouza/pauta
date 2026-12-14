// Headers de segurança em todas as respostas.
// - frame-ancestors 'none' / X-Frame-Options: o app não pode ser embutido em iframe (clickjacking).
// - Referrer-Policy: links de confirmação e de redefinir senha têm o token no caminho; para outros sites vai só a
//   origem, nunca o caminho.
// - HSTS só em produção (em http://localhost atrapalharia).
// Sem CSP completa por enquanto: o script de tema inline (app/layout.js) e os estilos do Primer exigiriam nonce.
const securityHeaders = [
    { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

/** @type {import("next").NextConfig} */
const nextConfig = {
    // Pasta de build configurável: os testes rodam um `next dev` por slot (TEST_SLOT) com distDir próprio
    // (.next-test-N), sem colidir com o lock do dev server normal (.next) nem com outros slots.
    distDir: process.env.NEXT_DIST_DIR || ".next",
    transpilePackages: ["@primer/react"],
    // Carregados direto do node_modules em vez de empacotados: o node-pg-migrate lê os arquivos de infra/migrations
    // em tempo de execução (import dinâmico por caminho), o @node-rs/argon2 é um binário nativo, e o pg e o
    // nodemailer usam módulos do Node que não ganham nada sendo empacotados.
    serverExternalPackages: ["pg", "node-pg-migrate", "@node-rs/argon2", "nodemailer", "web-push"],
    poweredByHeader: false,
    async headers() {
        return [
            { source: "/:path*", headers: securityHeaders },
            // Service worker (public/sw.js): sempre a versão nova, e só scripts do próprio site.
            {
                source: "/sw.js",
                headers: [
                    { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
                    { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
                ],
            },
        ];
    },
};

export default nextConfig;
