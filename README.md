# NBA Analytics 2.0

A tela **Jogos do dia** consulta o placar da ESPN, organiza a agenda no fuso de Brasília e permite ver equipes, placar, arena e situação de cada confronto. A data selecionada fica na URL para compartilhamento. Use **Atualizar** para consultar novamente. Uma resposta parcial é sinalizada na tela.

## Executar o piloto

Na raiz do projeto, com Python 3.12 e Node 24:

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
npm ci --prefix frontend
npm --prefix frontend run build
uvicorn agenda:app --port 8000
```

Abra `http://localhost:8000`. A API está em `/api/agenda?data=2026-11-18`. Rode `python -m unittest discover -s tests -v` para verificar a agenda e a paridade do motor.

## Publicação no Render

O arquivo `render.yaml` configura um único serviço web gratuito que serve o React e a API FastAPI. O deploy requer que o repositório independente esteja em um provedor Git conectado à conta Render. No painel Render, crie um **Blueprint** a partir desse repositório e confirme o plano **Free**. O piloto consulta a ESPN sem chave e usa a memória durante cada requisição. A publicação pública e a criação de contas são etapas externas ao build local.

## Prova de paridade do Matchup V4

O núcleo Python reproduziu as sete métricas do V4 em 12 cenários pré-jogo congelados. Em 84 comparações de projeção, 75 retornaram números e nove retornaram indisponível nas duas implementações. A maior diferença numérica foi de 7,11 × 10⁻¹⁵, abaixo da tolerância absoluta acordada de 0,000001. Ao conferir o histórico do commit de referência, a avaliação de meta, acerto e déficit coincidiu para as 23.709 previsões, incluindo 18.781 com resultado.

## Um achado que muda a interpretação do modelo

O commit de referência é `cf1d8e6e7586c84c37bfc8d187f65049088cd034` de `Skollvr/nba-dashboard`. A função de produção por minuto aceita pesos de 50% para a temporada, 30% para os últimos dez jogos e 20% para os últimos cinco. Na montagem normal do elenco, `build_team_table` calcula as contagens L10 e L5, mas as omite da tabela retornada. Nesse caminho, o V4 usa a taxa da temporada. As medianas recentes continuam influenciando os minutos.

Com o histórico sintético de 12 jogos e os mesmos 24,725 minutos, o caminho do painel projeta **21,678044 PTS**. Fornecer explicitamente as duas contagens produz **22,702529 PTS**. Os testes cobrem ambos os caminhos. Ativar as duas contagens por padrão em uma versão futura deve ser tratado como alteração versionada do modelo.

## Casos e critérios

| Cenário | Evidência comparada |
|---|---|
| Rotação normal | Quatro jogos, defesa geral, posição e histórico contra o adversário. |
| Antes e depois da transferência | O mesmo atleta tem oito jogos pela equipe anterior e depois doze no total. Os quatro jogos pela nova equipe entram apenas na segunda data. |
| Lesão e minutos externos | O atleta indisponível recebe zero mesmo com 34 minutos informados. Um controle com atleta disponível usa os 34 minutos. |
| Estreante, sem amostra e zero observado | Dois jogos ainda geram projeção. Sem jogos, as sete ficam indisponíveis. Um jogo com zero cestas de três conserva o zero observado. |
| Arremessos incompletos e limiar | Com tentativas ausentes em um de quatro jogos, FGA e 3PA ficam indisponíveis. Com um de cinco, a cobertura atinge os 80% exigidos. |
| Sem H2H | A parcela do confronto direto fica neutra. |
| Janelas explícitas | O teste de controle com contagens recentes fornecidas exerce os três pesos da produção por minuto. |

Para cada jogador, o teste identifica o cenário, a métrica e o estágio da primeira divergência. Compara minutos, quantidade de jogos, amostra H2H, taxa por minuto, sinais defensivos geral e posicional, sinal H2H, pontuação combinada e projeção final. O total de PRA usa seus três componentes. FGA usa tentativas de dois e de três. O teto de ±6% incide sobre o ajuste por componente.

A avaliação conserva a projeção decimal. Para 27,4 PTS, linha 27,5 e resultado 27, a meta é 28, o déficit é 1 e o Edge é −0,1. Também há casos de projeção inteira e projeção imediatamente acima do inteiro. O replay representa um Edge indisponível como nulo quando a interface de referência marca a linha como inativa.

## Como reproduzir

Na raiz deste projeto, com Python 3.11 ou superior, execute:

```sh
python3 -B -m unittest discover -s tests -p test_parity.py -v
```

O teste usa apenas a biblioteca padrão e os arquivos locais. As entradas em `fixtures/` descrevem partidas e perfis defensivos sintéticos. O arquivo `reference.json` contém as saídas do legado. O módulo `matchup.py` calcula as novas saídas sem importar o legado ou ler as respostas esperadas.

Para auditar a origem das respostas, execute no ambiente Python do projeto de referência, com suas dependências instaladas:

```sh
/workspace/.nba-dashboard-venv/bin/python -B tools/freeze_reference.py /workspace/nba-dashboard /tmp/nba-v4-conferencia.json --verify-history
cmp fixtures/reference.json /tmp/nba-v4-conferencia.json
```

O gerador lê o commit fixo com Git, extrai o código em um diretório temporário e executa a montagem de elenco e o enriquecimento do V4 com respostas locais nos pontos de integração. O cache do elenco é limpo entre cenários. Uma segunda geração produziu um arquivo idêntico byte a byte. A opção de histórico também lê os dois JSONL desse commit e compara a avaliação registro a registro com a leitura oficial do legado.

## Alcance da prova

Os casos exercitam o cálculo a partir de jogos da temporada já normalizados, status de lesão já resolvido e perfis de defesa fornecidos. A identificação entre provedores, o parser dos boletins, a geração dos percentis defensivos, a captura em tempo real e a interface ficam para fases futuras. A verificação histórica parte das projeções congeladas e confere sua avaliação. Os arquivos antigos não contêm todos os insumos para recalcular cada projeção original. Nenhum histórico foi importado para um banco ou enviado para fora do ambiente.

## Linhas e odds no perfil

O servidor consulta a SportsGameOdds v2 com a variável de ambiente `SPORTSGAMEODDS_API_KEY`. No Render, essa variável pertence ao serviço web, em **Environment**. As consultas de BetMGM e FanDuel compartilham um cache de cinco minutos por data. O perfil permite selecionar fundamento, casa ou linha manual e comparar a linha escolhida com as últimas cinco ou dez atuações pré-jogo. A contagem usa os jogos com estatística observada e separa valores acima, abaixo e iguais à linha.

## Publicação paralela no Vercel (Hobby)

O Vercel usa a mesma aplicação ASGI do Render (`agenda:app`), sem duplicar rotas ou alterar o `render.yaml`. O `pyproject.toml` indica explicitamente o entrypoint e mantém as dependências Python iguais às de `requirements.txt`. O Vercel compila o frontend com `npm ci --prefix frontend --include=dev && npm --prefix frontend run build` antes de empacotar o FastAPI. O resultado fica em `frontend/dist`, servido pelo `StaticFiles` já existente após as rotas `/api/*`. O Vercel pode promover esses arquivos ao CDN; a raiz e os parâmetros `?data=`, `?partida=` e `?radar=` continuam no mesmo domínio, sem rewrite nem CORS.

### Configuração e homologação

1. Importe o repositório existente no projeto Vercel **Hobby**, mantendo a raiz em `./` e o preset **FastAPI**. Em Build and Deployment, escolha Node.js **24.x**; Python 3.12 é definido no projeto. Deixe Install Command e Output Directory no padrão (não use `frontend` como raiz nem `frontend/dist` como output do projeto FastAPI). O comando de build consta em `vercel.json` e prevalece sobre o painel.
2. Em Settings > Environment Variables, adicione `SPORTSGAMEODDS_API_KEY` ao ambiente **Preview** e, apenas quando homologar produção, ao ambiente **Production**. Não use prefixo `VITE_` nem grave a chave no Git. Sem ela, agenda, elencos e históricos continuam disponíveis; as linhas retornam mensagem de indisponibilidade. A ESPN não precisa de chave.
3. Teste a branch `feature/vercel-hobby` em um **Preview Deployment**, sem promover nem mudar a branch de produção. Se o push não iniciar um deploy, abra Deployments > Create Deployment e selecione a branch/commit. No Hobby, o Vercel pode exigir que o autor do commit seja o titular da conta; nesse caso, o titular deve realizar um commit próprio na branch. Não altere o plano.
4. No endereço do preview, verifique `/api/health` (JSON `{"status":"ok"}`), `/`, `/api/agenda?data=2026-11-18`, `/?radar=1`, os assets JS/CSS, escudos e fotos. Abra uma partida e teste elenco, destaques, perfil/histórico e linhas pré-jogo (com chave). Confira também que o site e as APIs continuam no Render.
5. Somente depois da validação, solicite aprovação para integrar à `main`. O Render mantém sua configuração atual.

### Cache e limites

Os caches `async_lru` existentes ficam em memória e têm validade de 90 s (partida), 180 s (destaques e índice de boletins), 120 s (PDF do boletim) e 300 s (odds por dia). No Vercel, instâncias frias ou concorrentes podem perder ou não compartilhar esses caches; não são armazenamento persistente nem garantem deduplicação global. Isso pode aumentar chamadas à ESPN/SportsGameOdds, inclusive em relação ao Render. Não foi acrescentado cache CDN às respostas dinâmicas, para não atrasar a agenda ao vivo ou fixar respostas incompletas. Imagens mantêm seus cabeçalhos públicos existentes. Acompanhe o consumo da API e o tempo dos endpoints mais pesados. O Hobby não fornece um processo contínuo; alertas em segundo plano exigirão arquitetura própria e serão tratados em outra etapa.

### Testes locais

```sh
python -m pip install -r requirements.txt
npm ci --prefix frontend --include=dev
npm --prefix frontend run build
python -m unittest discover -s tests -v
node --test tests/*.test.mjs
```

Os testes exercitam o entrypoint, a paridade dos manifests, API e frontend compilado sem depender de uma chave real ou de APIs externas. O teste do frontend é pulado se o build não existir. A confirmação do empacotamento, CDN, tempo de inicialização e o acesso real às APIs é feita no preview do Vercel, não no teste local.

Referências oficiais: [FastAPI no Vercel](https://vercel.com/docs/frameworks/backend/fastapi), [Python runtime](https://vercel.com/docs/functions/runtimes/python), [planos](https://vercel.com/docs/plans) e [troubleshooting de colaboração](https://vercel.com/docs/deployments/troubleshoot-project-collaboration).
