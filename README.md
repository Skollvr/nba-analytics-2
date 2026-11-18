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
