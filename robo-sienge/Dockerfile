# Construir a partir da RAIZ do repositório: docker build -f robo-sienge/Dockerfile .
FROM mcr.microsoft.com/playwright:v1.59.1-noble
WORKDIR /app
RUN echo '{"type":"module"}' > package.json

COPY robo-sienge/package.json robo-sienge/
RUN cd robo-sienge && npm install --omit=dev

COPY robo-sienge/src robo-sienge/src
# Regras compartilhadas com o simulador
COPY src/lib/comissoes/sienge/filaSubstituicao.ts src/lib/comissoes/sienge/
COPY supabase/functions/_shared/comissoes/siengeProxy.ts supabase/functions/_shared/comissoes/siengeRecursos.ts supabase/functions/_shared/comissoes/

ENV ROBO_FILA=supabase
CMD ["node", "--experimental-strip-types", "robo-sienge/src/index.ts"]
