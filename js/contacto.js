/* ==========================================================================
   contacto.js  —  FORMULÁRIO DE CONTACTO
   --------------------------------------------------------------------------
   Responsável por:
     1. Validar os campos (nome e mensagem)
     2. Mostrar mensagens de erro junto de cada campo
     3. Enviar a mensagem por email (serviço FormSubmit; o endereço de destino
        está em js/config.js, em "formulario.emailDestino")
   ========================================================================== */

(function () {
  'use strict';

  const config = window.ESTUDIO_CONFIG;
  const formulario = document.getElementById('formulario-contacto');
  const estado = document.getElementById('estado-formulario');

  if (!formulario) return;

  /* Regras de validação: uma função por campo.
     Cada função devolve o texto do erro, ou '' se o campo estiver correcto. */
  const regras = {
    nome: function (valor) {
      if (valor.length < 2) return 'Escreva o seu nome.';
      return '';
    },
    contacto: function (valor) {
      // Telefone/WhatsApp (pelo menos 9 dígitos) ou email (com @ e ponto)
      const digitos = valor.replace(/\D/g, '').length;
      const pareceEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
      if (!pareceEmail && digitos < 9) return 'Indique um telefone, WhatsApp ou email válido.';
      return '';
    },
    mensagem: function (valor) {
      if (valor.length < 10) return 'A mensagem deve ter pelo menos 10 caracteres.';
      return '';
    }
  };

  /** Valida um campo e mostra/limpa o erro. Devolve true se estiver correcto. */
  function validarCampo(nome) {
    const campo = formulario.elements[nome];
    const erroEl = document.getElementById('erro-' + nome);
    const mensagemErro = regras[nome](campo.value.trim());

    erroEl.textContent = mensagemErro;
    // aria-invalid avisa os leitores de ecrã e activa o contorno vermelho (CSS)
    campo.setAttribute('aria-invalid', mensagemErro ? 'true' : 'false');
    return mensagemErro === '';
  }

  /* Valida cada campo quando o utilizador sai dele; e, se já tinha erro,
     volta a validar enquanto escreve (para o erro desaparecer logo que corrigido) */
  Object.keys(regras).forEach(function (nome) {
    const campo = formulario.elements[nome];
    campo.addEventListener('blur', function () { validarCampo(nome); });
    campo.addEventListener('input', function () {
      if (campo.getAttribute('aria-invalid') === 'true') validarCampo(nome);
    });
  });

  /** Mostra uma mensagem geral por baixo do botão */
  function mostrarEstado(texto, sucesso) {
    estado.textContent = texto;
    estado.classList.toggle('formulario__estado--sucesso', Boolean(sucesso));
  }

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault(); // Impede o navegador de recarregar a página
    mostrarEstado('', false);

    // Valida TODOS os campos (não pára no primeiro erro, para mostrar todos de uma vez)
    const resultados = Object.keys(regras).map(validarCampo);
    if (resultados.indexOf(false) !== -1) {
      // Leva o foco ao primeiro campo com erro
      const primeiroErro = formulario.querySelector('[aria-invalid="true"]');
      if (primeiroErro) primeiroErro.focus();
      mostrarEstado('Corrija os campos assinalados e tente de novo.', false);
      return;
    }

    // Campo-armadilha preenchido = robô: finge sucesso e não envia nada
    if (formulario.elements.site.value) {
      mostrarEstado('Mensagem enviada. Obrigado!', true);
      formulario.reset();
      return;
    }

    // Recolhe os valores
    const dados = {
      nome: formulario.elements.nome.value.trim(),
      contacto: formulario.elements.contacto.value.trim(),
      mensagem: formulario.elements.mensagem.value.trim()
    };

    enviarMensagem(dados);
  });

  /* ----------------------------------------------------------------------
     ENVIO DA MENSAGEM
     Recebe { nome, contacto, mensagem } já validados e envia-os por email
     através do FormSubmit (pedido AJAX em JSON). O destino vem de config.js.
     ---------------------------------------------------------------------- */
  const botao = formulario.querySelector('button[type="submit"]');

  function enviarMensagem(dados) {
    const destino = config.formulario && config.formulario.emailDestino;
    if (!destino) {
      mostrarEstado('De momento não é possível enviar mensagens por aqui. Use os contactos ao lado.', false);
      return;
    }

    botao.disabled = true;
    mostrarEstado('A enviar…', false);

    // Resposta fácil: se o cliente deixou um EMAIL, o campo "email" faz o botão
    // "Responder" do Gmail escrever directamente para ele (o FormSubmit usa-o como Reply-To).
    // Se deixou um TELEFONE, juntamos uma ligação de WhatsApp clicável no email recebido.
    const eEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.contacto);
    const extra = {};
    if (eEmail) {
      extra.email = dados.contacto;
    } else {
      let numero = dados.contacto.replace(/\D/g, '');
      if (numero.length === 9) numero = '244' + numero; // número angolano sem indicativo
      extra['Responder por WhatsApp'] = 'https://wa.me/' + numero;
    }

    fetch('https://formsubmit.co/ajax/' + encodeURIComponent(destino), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(Object.assign({
        _subject: config.formulario.assunto,
        _template: 'table',
        _captcha: 'false',
        Nome: dados.nome,
        Contacto: dados.contacto,
        Mensagem: dados.mensagem
      }, extra))
    })
      .then(function (resposta) {
        if (!resposta.ok) throw new Error('Resposta ' + resposta.status);
        return resposta.json();
      })
      .then(function (resultado) {
        // O FormSubmit responde success "true" (texto) ou true
        if (String(resultado.success) !== 'true') throw new Error(resultado.message || 'Falhou');
        mostrarEstado('Mensagem enviada. Obrigado! Responderemos em breve.', true);
        formulario.reset();
      })
      .catch(function () {
        mostrarEstado('Não foi possível enviar agora. Tente de novo ou fale connosco pelo WhatsApp.', false);
      })
      .finally(function () { botao.disabled = false; });
  }
})();
