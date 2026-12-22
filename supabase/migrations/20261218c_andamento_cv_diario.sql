-- Rotina diária do andamento no CV: chama a função cv-andamento às 6h (Brasília = 9h UTC).
--
-- Só aplicar DEPOIS de publicar a função cv-andamento (senão o agendamento chama uma
-- função que não existe). Usa o mesmo segredo da sincronização diária do CVCRM
-- (vault: cvcrm_cron_secret; na função: CRON_SECRET, que é um segredo do projeto).

BEGIN;

SELECT cron.unschedule('cv-andamento-diario')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cv-andamento-diario');

SELECT cron.schedule(
  'cv-andamento-diario',
  '0 9 * * *',
  $$
  SELECT net.http_post(
    url := 'https://zqhpzajznrvfxurakcyx.supabase.co/functions/v1/cv-andamento',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cvcrm_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 180000
  );
  $$
);

COMMIT;
