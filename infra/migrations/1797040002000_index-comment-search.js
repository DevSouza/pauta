// Busca nos comentários: a coluna search_vector já é gerada para todas as linhas de posts (comentários inclusive),
// mas o índice de busca só cobria as discussões. Este cobre os comentários não excluídos, que a listagem consulta
// para achar a discussão de um comentário que casa com a busca.
export const up = (pgm) => {
    pgm.sql("CREATE INDEX posts_comment_search_idx ON posts USING gin (search_vector) WHERE parent_id IS NOT NULL AND deleted_at IS NULL;");
};

export const down = false;
