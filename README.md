# Prime Escalas

Aplicação administrativa do Posto Atlântic, Sertaneja, PR. Next.js App Router, TypeScript estrito, CSS Modules e Firebase modular. O acesso é individual. Funcionários recebem apenas os arquivos exportados.

## Ambiente

Use Node 24 ou 26 com npm. Execute `npm ci` na raiz. O projeto inclui Firebase CLI como dependência de desenvolvimento. Para o emulador desta versão instale Java 25 e confirme com `java -version`. A fonte Inter vem do pacote local via next/font e dispensa baixar fontes durante o build.

## Usar localmente sem credenciais

1. Copie .env.example para .env.local e mude NEXT_PUBLIC_EMULATORS para true. Deixe os demais campos vazios. Essa opção funciona apenas no servidor de desenvolvimento.
2. Em um terminal execute `npm run emulators`. No Windows com a distribuição portátil já baixada nesta máquina, antes execute `$env:Path = "$PWD\.java\jdk-25.0.5.1+2-jre\bin;$env:Path"`.
3. Quando Auth (9099) e Firestore (8080) estiverem prontos, execute `npm run local` em outro terminal. O script usa apenas 127.0.0.1, cria ou reutiliza uma conta de teste e coloca seu UID na cópia das regras em memória. Repita depois de reiniciar os emuladores ou editar firestore.rules.
4. Execute `npm run dev` e abra http://127.0.0.1:3000. Entre com admin@example.test e senha Prime-Local-2026. Essa conta é descartável e restrita ao projeto local demo-prime. Nunca use esses dados em produção.
5. Use Funcionários → Cadastrar funcionário para adicionar exemplos. Os emuladores em memória descartam os dados ao encerrar. Não use informações pessoais reais neles.

## Firebase de produção

1. Crie um projeto Firebase e registre um app Web. Em Authentication, habilite E-mail/senha. Em Usuários, adicione manualmente o proprietário com e-mail real e senha exclusiva. Copie o UID da conta. Não existe formulário de cadastro na aplicação.
2. Crie Cloud Firestore no modo de produção, banco (default). Escolha a região considerando a operação no Paraná. Não é necessário Storage.
3. Em firestore.rules confira os dois UIDs em isAdmin(). O proprietário e o administrador têm os mesmos acessos aos dados do posto, com contas e senhas separadas. Publique as regras pelo console do Firestore ou execute `npx firebase login` e `npx firebase deploy --only firestore:rules --project escala-57499`. Para revogar o acesso de uma conta, remova seu UID e publique novamente. Alterar a senha da conta existente não exige editar as regras.
4. Em Configurações do projeto → Seus aplicativos, copie a configuração Web para .env.local usando o modelo .env.example. Preencha os campos NEXT_PUBLIC_FIREBASE_API_KEY, AUTH_DOMAIN, PROJECT_ID, MESSAGING_SENDER_ID e APP_ID (todos com o prefixo NEXT_PUBLIC_FIREBASE_) com apiKey, authDomain, projectId, messagingSenderId e appId, respectivamente. Defina NEXT_PUBLIC_EMULATORS=false. Nunca insira chaves privadas ou contas de serviço. Reinicie o servidor.
5. Verifique o login. Na primeira entrada autorizada uma transação cria settings/general e os três turnos. Não são inseridos funcionários automaticamente. Configure a referência semanal, intervalos, dias abertos e critérios antes do uso. O painel mostra a previsão dos turnos em America/Sao_Paulo, sem registro de ponto. A autenticação do navegador persiste até sair da conta.

## Fluxo e critérios

- Cadastre funcionários e horários. Informe a carga semanal do funcionário em horas (40,5 equivale a 40h30) ou deixe em branco para usar a referência geral. A referência em Configurações e os intervalos usam minutos. Para turnos sem pausa, informe zero. Um intervalo vazio deixa a carga líquida pendente. Turnos começam e terminam no mesmo dia.
- Em Escalas → Nova escala escolha participantes e período. Os blocos de sete dias começam na data inicial. O mensal começa no dia 1. A duplicação mantém a posição dos dias, inclusive em meses de comprimentos diferentes. Revise os novos dias quando o mês for maior.
- Clique em uma célula ou selecione vários dias e aplique um horário. Clique no cabeçalho da data para marcar feriado ou anotar. O título da escala e as observações internas ficam fora dos documentos públicos. Férias e atestados aparecem como Ausente. Revise o texto livre público para evitar divulgar informações privadas.
- Aguarde o indicador Salvo. Alterações são agrupadas após 650 ms e gravadas com verificação da revisão em transação. Use uma aba por vez. Em conflito, mantenha a aba aberta e registre as mudanças pendentes antes de recarregar e reaplicá-las. A revisão evita substituir uma versão mais recente. Não há edição offline garantida.
- O resumo confere dias, folgas, horas e sequências adjacentes de escalas finalizadas. Ausências especiais e semanas parciais são identificadas separadamente. A conferência é orientativa. A cobertura é contada por dia e por turno cadastrado ativo, sem cálculo de cobertura minuto a minuto. O padrão é 5 dias, 2 folgas, 44 horas, limite de 5 dias seguidos e mínimo de uma pessoa por dia. Mínimo zero por turno desativa esse alerta.
- Complete as células e confirme os alertas para finalizar. Reabrir remove temporariamente a escala do painel de hoje. A exclusão de escalas apaga também as células. Pessoas com histórico são excluídas logicamente. Cada célula preserva os dados originais do turno.
- Em Exportar ou Compartilhar escolha formato e filtros, confira a prévia e gere. Há um PNG por semana, download ZIP e PDF A4 paisagem com uma semana por página. A página se ajusta ao conteúdo. Para equipes grandes ou textos longos, confira a legibilidade e filtre por funcionário. Em HTTPS e navegadores compatíveis, selecione o WhatsApp no menu nativo. Também é possível baixar e anexar manualmente.

## Importar a escala do Excel

Quando a aba contém várias semanas completas, “Todas as semanas” cria um rascunho por semana em uma única transação. A prévia inclui todas as datas. Se já houver uma escala para parte do período, selecione apenas os períodos que faltam para evitar duplicidades. O mês completo, a quinzena ou as três semanas continuam selecionados por padrão quando cobrem toda a aba.

Em Escalas → Importar Excel, arraste ou selecione um arquivo .xlsx sem senha, de até 5 MB. A leitura é local. Escolha a aba e o período e confira os nomes, horários e pendências antes de confirmar. O sistema cria um rascunho independente, mesmo se houver sobreposição. O arquivo original não é enviado ao Firebase.

O modelo esperado repete pares de colunas, com “horario” e uma data como “21/12/2026 seg” no cabeçalho. Cada linha traz o intervalo (por exemplo, “06 a 16”) seguido de “Luiz trabalha”, ou horário em branco e “Luiz folga”. São aceitos também férias, atestado e feriado. A ordem dos nomes pode variar. Repita os cabeçalhos a cada semana na mesma aba. Para importar um mês inteiro, inclua todas as datas do mês. Não há combinação automática entre abas.

Nomes sem correspondência única devem ser associados manualmente a funcionários ativos. Horários sem turno equivalente entram como personalizados. A planilha não é recalculada e cores não determinam horários. Confira os avisos do arquivo original e ajuste células pendentes na prévia ou no editor.

## Verificação

- `npm run lint` e `npm test` para análise estática e testes de calendário, histórico, regras de jornada e divisão das exportações.
- `npm run test:rules` com o Firestore Emulator ativo. Usa um projeto local de teste e simula três perfis. Mensagens PERMISSION_DENIED são esperadas nas negativas.
- `node tests/browser.mjs` com Edge instalado, conta local preparada e servidor de desenvolvimento em 127.0.0.1:3000. Cria equipe e escala de teste no emulador, finaliza, recarrega, baixa e verifica PNG e PDF de duas semanas e verifica a largura em tela móvel. Execute em base descartável.
- `npm run build` e `npm start` para a versão de produção. O build exige as variáveis de produção para login real. Sem configuração a página orienta configurar o ambiente.

## Vercel

Importe o repositório privado como projeto Next.js na raiz. Mantenha o comando de build npm run build. Configure as cinco variáveis públicas do app Web e NEXT_PUBLIC_EMULATORS=false no ambiente de produção. Separe os projetos de teste e produção. Publique as regras do Firebase conforme acima. Adicione o domínio HTTPS da aplicação aos domínios autorizados de Authentication. Faça novo deploy ao mudar variáveis públicas. Teste entrada, alteração de senha, CRUD, exportação e saída com a conta do proprietário antes de cadastrar dados reais.

## Organização

src/app define rotas e estilos básicos. src/components contém os módulos visuais. src/firebase.ts centraliza Auth, Firestore, auditoria e transações. src/domain.ts define os tipos, datas e horários. src/validate.ts implementa o resumo e os alertas. A aplicação lê o histórico ao entrar e reutiliza células de revisões inalteradas nas atualizações da sessão. Monitore o volume de leituras e os limites de transações do Firestore ao ampliar a equipe ou o histórico.
