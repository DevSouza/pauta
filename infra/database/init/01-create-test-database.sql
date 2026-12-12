-- Executado pelo entrypoint do Postgres só na criação do volume (primeiro `services:up` ou depois de `services:reset`).
-- Banco separado para os testes automatizados, que podem apagar e recriar tudo sem afetar o de desenvolvimento.
CREATE DATABASE pauta_test OWNER local_user;
