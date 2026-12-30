# Área do cliente — como ligar ao Supabase

As páginas `cliente.html` (cliente) e `admin.html` (estúdio) já estão prontas.
Enquanto não ligar o Supabase, funcionam em **modo demonstração** (dados só no
navegador, para experimentar). Para guardar as fotos e escolhas a sério:

## 1. Criar o projecto (uma vez, ~5 minutos)
1. Entre em <https://supabase.com> e crie uma conta (pode usar o Google/GitHub).
2. **New project**: nome `nkela-studios`, uma palavra-passe forte para a base de
   dados (guarde-a) e a região mais próxima (Europa). Espere cerca de 2 minutos.

## 2. Criar as tabelas e a pasta das fotos
1. No menu da esquerda: **SQL Editor → New query**.
2. Abra o ficheiro `supabase/schema.sql`, copie TUDO, cole no editor e carregue em **Run**.
   Deve aparecer "Success". Pode voltar a correr sem problema.

## 3. Criar o acesso do estúdio (administrador)
1. **Authentication → Users → Add user → Create new user**: escreva o email e uma
   palavra-passe do estúdio e marque **Auto Confirm User**.
2. **IMPORTANTE:** **Authentication → Sign In / Providers → (Email)** e desligue
   **"Allow new users to sign up"**. Assim ninguém mais consegue criar conta.

## 4. Ligar o site
1. **Project Settings → API**: copie o **Project URL** e a chave **anon public**.
2. Cole-os em `js/config.js`, no bloco `nuvem` (`url` e `chavePublica`).
   (A chave "anon" é pública por desenho e pode ficar no site. NUNCA use a
   chave "service_role".)

## 5. Usar
- Estúdio: abra `admin.html`, entre, **crie a galeria** (nome, limite de fotos e
  código), **carregue as fotos** (são reduzidas no navegador; os originais ficam
  consigo) e **copie o link** para enviar ao cliente.
- Cliente: abre `cliente.html`, escreve o código (ou usa o link), escolhe as fotos
  até ao limite e carrega em **Enviar escolha**. O estúdio recebe um email e vê as
  escolhidas no painel, com o **nome original** de cada foto para as encontrar.

## Bom saber
- **Espaço grátis:** 1 GB de fotos. Cada foto ocupa ~0,3 MB (versão de
  visualização + miniatura), ou seja, cerca de 3 000 fotos. Apague as galerias
  antigas quando o trabalho estiver entregue.
- **Projecto gratuito pausa** após 1 semana sem uso. Basta entrar no painel do
  Supabase e carregar em "Restore" (os dados não se perdem). Para uso comercial
  contínuo, o plano Pro evita isto.
- **Segurança:** o cliente só vê a galeria cujo código conhece; os códigos têm 6
  caracteres aleatórios e as fotos têm nomes impossíveis de adivinhar. As tabelas
  só aceitam escrita do administrador autenticado.
- **Protecção das fotos:** nenhum site consegue bloquear uma captura de ecrã.
  Para dificultar, o cliente só recebe fotos reduzidas, sem botão de descarregar,
  sem "guardar imagem", e as fotos escondem-se ao sair da janela.

## Painel de gestão e níveis de acesso

Execute também o ficheiro `supabase/painel.sql` (SQL Editor → colar → Run). Já foi aplicado no projecto `nkela_studios`.

| Nível | O que vê |
|---|---|
| Administrador | Tudo: galerias, serviços com valores e pagamentos, despesas, relatórios de dinheiro e equipa |
| Gestor | Galerias e serviços **sem valores**; relatórios só com contagens |
| Assistente | Só galerias: ver e carregar fotos |

**Dar acesso a um colaborador:** em Supabase → Authentication → Users → Add user (email + palavra-passe, com *Auto Confirm User*). Depois, no painel (separador **Equipa**), escolha o nome e o nível dele e clique em **Dar acesso**. Até lá, a conta não consegue entrar.

Os valores e pagamentos só existem em tabelas que a base de dados recusa a quem não é administrador, por isso um gestor não os consegue ver mesmo mexendo no navegador.

### Pacotes, preços e descontos
No separador **Serviços**, os pacotes e os preços vêm sozinhos da Loja do site (`js/dados.js`). Escolhe-se o tipo e o pacote, o preço aparece, e indica-se o desconto (em Kz ou em %). Execute também a "ATUALIZAÇÃO 2" no fim de `supabase/painel.sql` (já aplicada no projecto `nkela_studios`).
