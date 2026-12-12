/** @type {import("next").NextConfig} */
const nextConfig = {
    // Pasta de build configurável: os testes rodam um `next dev` por slot (TEST_SLOT) com distDir próprio
    // (.next-test-N), sem colidir com o lock do dev server normal (.next) nem com outros slots.
    distDir: process.env.NEXT_DIST_DIR || ".next",
    transpilePackages: ["@primer/react"],
    // Carregados direto do node_modules em vez de empacotados: o node-pg-migrate lê os arquivos de infra/migrations
    // em tempo de execução (import dinâmico por caminho), o @node-rs/argon2 é um binário nativo, e o pg e o
    // nodemailer usam módulos do Node que não ganham nada sendo empacotados.
    serverExternalPackages: ["pg", "node-pg-migrate", "@node-rs/argon2", "nodemailer"],
};

export default nextConfig;
