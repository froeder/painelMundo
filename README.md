# Painel do mundo

Mapa-múndi em que cada país ganha uma cor conforme o risco (verde, amarelo, laranja, vermelho). Um toque no país abre a ficha com indicadores, conflitos, alertas e notícias. Da ficha também dá para comparar dois países lado a lado. Tudo vem de dados abertos, sem precisar de chave de API.

Node.js puro, sem dependências para instalar. Usa por volta de 165 MB de RAM em repouso.

Para comparar, abra um país, toque em "Comparar com outro país" e escolha o segundo no mapa ou na busca. O endereço guarda a dupla (ex.: `/#BRA-ARG`), então dá para salvar nos favoritos.

## Alerta global de 0 a 5

O botão "Alerta global", no topo, resume a situação do mundo em quatro temas: paz, catástrofes, clima e meio ambiente. Cada país tem o próprio alerta com os mesmos temas, na ficha e na camada "Alerta (0 a 5)" do mapa. A pontuação do dia fica gravada, e a evolução aparece em gráfico a partir do terceiro dia.

Os níveis são 0 calmo, 1 baixo, 2 moderado, 3 alto, 4 muito alto e 5 extremo. Os cortes e pesos ficam em `lib/alerta.js`. Não é um índice oficial.

### Notícias de última hora

Os dados de mortes em conflitos chegam com semanas de atraso. Para reagir no mesmo dia, `lib/crise.js` lê as manchetes dos últimos 5 dias e identifica o país que está **sofrendo** uma ação militar ("Rússia condena ataque dos EUA a Cuba" conta para Cuba). Com 3 ou mais manchetes e uma segunda confirmação (outro veículo, a GDELT ou 6 manchetes), o país vai a pelo menos 80 no risco e 4 de 5 no alerta. Ameaças e hipóteses não contam.

## Filtro do mapa

Com um filtro ativo (inflação, por exemplo), tocar em um país mostra só aquele indicador: valor, posição, evolução e comparação com os vizinhos. "Ver ficha completa" abre o resto.

## Subir no Coolify

1. **New Resource → Private Repository (GitHub App)** e escolha `froeder/painelMundo`, branch `main`.
2. Em **Build Pack**, escolha **Docker Compose** (arquivo `/docker-compose.yml`).
3. **Deploy**. O painel abre em `http://seu-servidor:8095`.

Se a porta 8095 estiver ocupada, defina a variável `PORTA`. O painel não tem senha: mantenha o acesso só pelo Tailscale.

A primeira coleta leva alguns minutos, e as cores mudam conforme as fontes chegam. Em "Fontes e última atualização", no fim do painel, dá para ver o que chegou e o que falhou. Os dados ficam no volume `painel_mundo_dados` e sobrevivem a novos deploys.

### Variáveis (todas opcionais)

| Variável | Para que serve |
|---|---|
| `PORTA` | Porta no servidor (padrão `8095`) |
| `OMNIROUTE_BASE_URL` | Endereço da API, com `/v1` no fim. Ex.: `http://seu-servidor:PORTA/v1` |
| `OMNIROUTE_API_KEY` | Chave do OmniRoute |
| `OMNIROUTE_MODEL` | Combo ou modelo usado no resumo |

Com a URL e o modelo preenchidos, aparece o botão "Resumir a situação com IA". Ele só gasta cota quando alguém toca, e cada resumo vale por 12 horas.

## Fontes

| Fonte | O que traz | Atualiza |
|---|---|---|
| Banco Mundial | economia, população, saúde, educação, governo | 7 dias |
| FMI | PIB, dívida, inflação, desemprego, com projeções | 7 dias |
| UCDP | mortes em conflitos armados, por mês | 1 dia (dados mensais) |
| GDELT | eventos noticiados no mundo todo, últimas 72 h | 15 min |
| RSS de veículos em português | manchetes, tensão e ações militares em andamento | 15 min |
| Departamento de Estado dos EUA | alertas de viagem | 6 h |
| GDACS | terremotos, ciclones, enchentes, secas | 2 h |
| Open-Meteo | tempo severo previsto e qualidade do ar (Copernicus) em 352 cidades | 6 h e 12 h |
| NOAA | El Niño e La Niña (índice ONI) | 1 dia (dado mensal) |
| NASA GISTEMP | temperatura média do planeta | 1 dia (dado mensal) |
| ExchangeRate-API | câmbio | 12 h |

## Como a nota é calculada

Média de 0 a 100 com pesos: conflitos e violência 25, estabilidade política 20, tensão no noticiário 15, alerta de viagem 15, economia 15, condições de vida e desastres 10. Pilar sem dado sai da conta.

| Nota | Nível |
|---|---|
| 0 a 24 | Estável |
| 25 a 44 | Atenção |
| 45 a 64 | Risco elevado |
| 65 ou mais | Risco crítico |

Notas mínimas para a média não esconder uma situação grave: ação militar noticiada agora, 80; guerra em curso, 75; noticiário em escalada junto de outro sinal, 66; alerta de viagem nível 4, 65; nível 3, 45.

Pesos, faixas e pisos ficam em `lib/risco.js`.

## Limites

- É uma leitura automática, não uma previsão.
- O alerta de viagem reflete a visão do governo dos EUA e não cobre os próprios EUA.
- A UCDP conta as mortes onde aconteceram, não por quem está em guerra.
- As fronteiras são as do Natural Earth, que mostra o controle de fato em áreas disputadas, como a Crimeia.

## Desenvolvimento

```bash
npm start                                              # usa a internet de verdade
npm test                                               # testes, sem internet
node --require ./test/internet-falsa.js server.js      # tela com dados inventados
```

Mapa e cidades: Natural Earth. O Open-Meteo é gratuito para uso não comercial (CC BY 4.0). Cadastro de países: `mledoze/countries` (ODbL) e `datasets/country-codes`.
