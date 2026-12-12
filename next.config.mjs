/** @type {import("next").NextConfig} */
const nextConfig = {
    transpilePackages: ["@primer/react"],
    // Carregados direto do node_modules em vez de empacotados: o node-pg-migrate lê os arquivos de infra/migrations
    // em tempo de execução (import dinâmico por caminho), o que não funciona de dentro do bundle.
    serverExternalPackages: ["pg", "node-pg-migrate"],
};

export default nextConfig;
