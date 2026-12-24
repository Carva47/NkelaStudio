/* ==========================================================================
   config.js  —  DADOS DO ESTÚDIO
   --------------------------------------------------------------------------
   Aqui ficam as informações que mudam de estúdio para estúdio: nome,
   contactos, redes sociais, moeda, etc. Edite os valores entre aspas.
   Não precisa de mexer no HTML para actualizar estes dados.

   Como funciona: este ficheiro cria uma variável global chamada
   "ESTUDIO_CONFIG". O ficheiro main.js lê-a e preenche o site.
   ========================================================================== */

window.ESTUDIO_CONFIG = {

  /* Nome do estúdio (aparece no menu, hero, "Sobre" e rodapé) */
  nome: 'Nkela Studios',

  /* Frase curta por baixo do logótipo, na primeira secção */
  slogan: 'Galeria de histórias, memórias e artes visuais',

  /* Caminho para o logótipo. Coloque o ficheiro na pasta "img" e escreva
     aqui o caminho. O logótipo actual (fundo transparente, para fundos escuros)
     está em 'img/marca/logo-fundo-escuro.png'.
     Se deixar vazio (''), o site mostra o nome do estúdio em texto. */
  logo: 'img/marca/logo-fundo-escuro.png',

  /* ----- CONTACTOS ----- */
  contacto: {
    /* Email: deixe vazio ('') enquanto o estúdio não tiver um — não aparece no site. */
    email: '',
    telefone: '+244 911 844 888',

    /* Número de WhatsApp: só dígitos, com indicativo do país e sem "+".
       É para este número que vão as encomendas (as mensagens do formulário vão por email). */
    whatsapp: '244911844888',

    /* Mensagem que já vem escrita quando o visitante clica num botão de WhatsApp
       (botão flutuante e cartão de contacto). O visitante pode editá-la antes de enviar. */
    mensagemInicial: 'Olá, Nkela Studios! Vi o vosso site e gostaria de saber mais sobre os vossos serviços de fotografia e vídeo.',

    /* Morada: cada item da lista é uma linha. */
    morada: ['Ilha de Luanda, Avenida Mortala Mohamed', 'Junto à Unitel']
  },

  /* ----- FORMULÁRIO DE CONTACTO -----
     As mensagens chegam por email a "emailDestino". O envio é feito pelo EmailJS
     (emailjs.com), que permite mostrar o NOME DO CLIENTE como remetente e usar o
     email dele em "Responder". Preencha os 3 códigos da conta EmailJS abaixo
     (Service ID, Template ID e Public Key). Enquanto estiverem vazios, o site usa
     o FormSubmit como alternativa (remetente "FormSubmit", sem o nome do cliente). */
  formulario: {
    emailDestino: 'nvualacanvula@gmail.com',
    assunto: 'Nova mensagem do site Nkela Studios',
    emailjs: {
      serviceId: 'service_zmjfcsk',
      templateId: 'template_phhjo3h',
      chavePublica: 'f9U5pIumofZT1xxxP'
    }
  },

  /* ----- ÁREA DO CLIENTE (escolha de fotos) -----
     As fotos dos clientes e as escolhas ficam guardadas no Supabase (supabase.com,
     conta gratuita). Preencha o endereço do projecto e a chave pública ("anon")
     que aparecem em Supabase > Project Settings > API. Os passos completos estão
     em supabase/LEIA-ME.md.
     Enquanto estiverem vazios, as páginas cliente.html e admin.html funcionam em
     MODO DEMONSTRAÇÃO (dados só no navegador, para experimentar). */
  /* Painel de gestão (admin.html): listas que aparecem nos formulários.
     Pode acrescentar ou mudar à vontade — é só texto. */
  painel: {
    tiposServico: ['Casamento', 'Noivado', 'Chá de panelas', 'Aniversário Adulto', 'Aniversário Kids', 'Gestante',
      'New Born', 'Baptismo', 'Sessão simples', 'Corporativo', 'Quadro', 'Álbum', 'Vídeo', 'Outro'],
    categoriasDespesa: ['Renda', 'Equipamento', 'Impressão', 'Transporte', 'Salários', 'Marketing', 'Outros'],
    moeda: 'Kz'
  },

  nuvem: {
    url: 'https://btarfxeggzptophkoonc.supabase.co',   // projecto nkela_studios
    chavePublica: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ0YXJmeGVnZ3pwdG9waGtvb25jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMTc3NjgsImV4cCI6MjExMzU5Mzc2OH0.0VUcILCJkTi4d3WBWmYwUNJg8hi039zHNqSwAYfWcoE'  // chave "anon public" (pode ficar no site; é pública por desenho)
  },

  /* ----- REDES SOCIAIS -----
     Cole o endereço completo (https://...). Se deixar vazio (''),
     o ícone dessa rede some do site. */
  redes: {
    instagram: 'https://www.instagram.com/nkelastudios/',
    facebook: 'https://web.facebook.com/nkelastudios',
    tiktok: 'https://www.tiktok.com/@nkelastudios',
    youtube: ''
  },

  /* Texto mostrado ao lado de cada ícone na secção Contacto */
  redesTexto: {
    instagram: '@nkelastudios',
    facebook: 'Nkela Studios',
    tiktok: '@nkelastudios'
  },

  /* ----- MOEDA (usada nos preços da loja) ----- */
  moeda: {
    simbolo: 'Kz',      // Aparece depois do valor: "25 000 Kz"
    local: 'pt-PT'      // Formato dos números (separador de milhares)
  }
};
