# Auditoria da página de confronto · 18/11/2026

## Estatísticas

Confrontei o histórico entregue pela API com as linhas individuais das súmulas da ESPN para PHI × ORL. A seleção usou o horário da partida, 21h de Brasília, como limite exclusivo. Consultei as súmulas separadamente do histórico de temporada que alimenta a página.

| Atleta | Atuações anteriores conferidas | Média de PRA nas últimas 5 |
| --- | ---: | ---: |
| Tyrese Maxey | 15 | 35,0 |
| Franz Wagner | 13 | 47,0 |
| Jaylen Brown | 14 | 33,8 |

As 42 atuações coincidiram para minutos, PTS, REB, AST, PRA, FGM, FGA, 3PM, 3PA, FTM, FTA, STL, BLK e TO. O PRA de cada atuação foi recalculado pela soma de pontos, rebotes e assistências. Conferi as três abas, os gráficos e os filtros de 5 jogos, 10 jogos e temporada. Em cada tamanho de tela, os 153 valores dos cartões coincidiram com os cálculos das súmulas, dentro do arredondamento de exibição. Por exemplo, os 41 acertos em 72 tentativas de Maxey nas últimas cinco partidas resultam em 56,9% de quadra.

O aproveitamento usa a soma dos acertos dividida pela soma das tentativas. Zero tentativas aparece como travessão. Uma média usa as atuações com dados para aquela métrica. Quando falta um dos três componentes do PRA, o jogo fica fora da média de PRA. Em amostras incompletas, as médias individuais de pontos, rebotes e assistências podem ter denominadores diferentes.

## Disponibilidade e Top 3

O ranking anterior usava o elenco e as cinco atuações recentes, sem consultar a situação do jogador para o confronto. Isso permitia que Brown aparecesse com 33,8 de PRA. O boletim de 18/11 às 15h30 de Brasília registra **Out** por distensão na musculatura posterior da coxa esquerda. [Boletim oficial da NBA](https://ak-static.cms.nba.com/referee/injury/Injury-Report_2026-11-18_01_30PM.pdf)

A ficha agora identifica fonte e horário da informação. A consulta considera o boletim publicado até o momento da consulta ou o início da partida, o que vier primeiro, e verifica data, confronto, equipe e atleta. Antes do jogo, uma atualização recente identificada no relatório da partida da ESPN pode complementar a NBA. Na falta de confirmação, a ficha e o ranking exibem **Desconhecido**.

Atletas marcados como **Fora** ou **Suspenso** saem das quatro categorias de destaques. Continuam no seletor, com acesso ao histórico. No teste de PHI × ORL, Brown ficou fora das quatro listas. O Top 3 geral ficou com Franz Wagner (47,0), Tyrese Maxey (35,0) e Anthony Black (29,6).

## Interface e navegação

- O histórico da API tinha um limite de dez atuações. A opção **Temporada** agora cobre todas as atuações elegíveis devolvidas pela fonte.
- Registros de ausência com zeros ou indicações de que o atleta não jogou são desconsiderados. Um zero observado em uma atuação válida continua valendo zero. Dados ausentes preservam o travessão.
- O acesso direto apenas pelo identificador do confronto agora permite retornar à data daquela partida na agenda. Antes, o retorno podia levar à data atual.
- A chave de tema funciona na agenda e no confronto. A escolha persiste ao recarregar quando o navegador permite armazenamento local. A ficha apresenta posição em português quando a abreviação é reconhecida e preserva números de camisa como 0.
- No celular, gráficos extensos e tabelas podem ser rolados horizontalmente dentro da ficha.

## Resultado dos testes

| Verificação | Resultado |
| --- | --- |
| Suíte Python, incluindo recorte temporal, troca de equipe, ausência, fonte indisponível, suspensão e seleção para o ranking | 17 passaram |
| Testes de médias e aproveitamento na interface | 2 passaram |
| Compilação de produção, incluindo verificação de tipos | Passou |
| Chromium em 1440 × 960 e 390 × 844 | Passou para seleção de atleta, visitante/mandante, troca de data e jogo, URL direta, temas, cartões, gráficos e quantidade de linhas |
| Histórico vazio, camisa/posição ausentes, troca com resposta atrasada e nova tentativa após erro | Passou em tela de 360 px |
| Temporada em tela de 320 px | Gráfico rolável e página sem transbordamento horizontal |

A verificação numérica cobre a amostra acima, com duas consultas da mesma fonte estatística. O teste móvel usou Chromium em dimensões de celular. A disponibilidade reflete o horário do boletim e pode mudar. Um atleta sem confirmação pode aparecer com **Desconhecido**. O Top 3 descreve produção recente e não confirma escalação.

[Histórico e súmulas na ESPN](https://www.espn.com/nba/game/_/gameId/401910010) · [Índice de boletins da NBA](https://official.nba.com/nba-injury-report-2026-27-season/)
