import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import prettierConfig from "eslint-config-prettier";

const config = [
    {
        ignores: [".next/**", ".next-test-*/**", ".jest-cache/**", ".test-logs/**", "node_modules/**"],
    },
    ...nextCoreWebVitals,
    prettierConfig,
];

export default config;
