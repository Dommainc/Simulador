-- Sincronização com o CVCRM passa de hora em hora para uma vez por dia, às
-- 12h (horário de Brasília).
--
-- `cron.timezone` neste banco é GMT (UTC) — 12h em Brasília (UTC-3, sem
-- horário de verão desde 2019) é 15h UTC. A agenda continua guardada em UTC;
-- é só a leitura "às 12h" que depende da conversão.
--
-- O job original (`cvcrm-sync-horaria`) não veio de uma migration — foi
-- criado fora do controle de versão quando a sincronização automática entrou
-- em produção (20260909_sincronismo_automatico_cvcrm.sql já pressupõe a
-- agenda, mas nunca a declarou). Substituo pelo nome por inteiro, para não
-- deixar um "-horaria" enganando quem ler o catálogo de jobs depois.

BEGIN;

SELECT cron.unschedule('cvcrm-sync-horaria')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'cvcrm-sync-horaria');

SELECT cron.schedule(
  'cvcrm-sync-diaria',
  '0 15 * * *',
  $$
  SELECT net.http_post(
    url := 'https://zqhpzajznrvfxurakcyx.supabase.co/functions/v1/cv-crm-sync',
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
