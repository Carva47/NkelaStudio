/* ==========================================================================
   contacto.js  —  FORMULÁRIO DE CONTACTO
   --------------------------------------------------------------------------
   Responsável por:
     1. Validar os campos (nome e mensagem)
     2. Mostrar mensagens de erro junto de cada campo
     3. Enviar a mensagem por email, através do serviço gratuito FormSubmit
        (formsubmit.co). O email de destino está em js/config.js
        (contacto.emailFormulario).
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
      if (valor.length < 6) return 'Indique um telefone, WhatsApp ou email para lhe respondermos.';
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
     através do FormSubmit (pedido "fetch" para o endereço /ajax/<email>).
     ---------------------------------------------------------------------- */
  const botaoEnviar = formulario.querySelector('[type="submit"]');
  let aEnviar = false; // Evita enviar duas vezes se o visitante clicar várias vezes

  function enviarMensagem(dados) {
    const destino = config.contacto.emailFormulario;
    if (!destino) {
      mostrarEstado('De momento não é possível enviar mensagens por aqui. Use os contactos ao lado.', false);
      return;
    }
    // Robôs preenchem o campo-armadilha: fingimos sucesso e não enviamos nada
    if (formulario.elements.site.value) {
      mostrarEstado('Mensagem enviada. Obrigado!', true);
      formulario.reset();
      return;
    }
    if (aEnviar) return;
    aEnviar = true;
    botaoEnviar.disabled = true;
    mostrarEstado('A enviar...', false);

    fetch('https://formsubmit.co/ajax/' + destino, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        _subject: 'Nova mensagem do site — ' + dados.nome,
        _template: 'table',
        _captcha: 'false',
        Nome: dados.nome,
        Contacto: dados.contacto,
        Mensagem: dados.mensagem
      })
    })
      .then(function (resposta) {
        return resposta.json().then(function (corpo) { return { ok: resposta.ok, corpo: corpo }; });
      })
      .then(function (r) {
        if (!r.ok || String(r.corpo.success) === 'false') throw new Error('falha');
        mostrarEstado('Mensagem enviada. Obrigado! Responderemos em breve.', true);
        formulario.reset();
      })
      .catch(function () {
        mostrarEstado('Não foi possível enviar agora. Tente de novo ou fale connosco pelo WhatsApp.', false);
      })
      .then(function () {
        aEnviar = false;
        botaoEnviar.disabled = false;
      });
  }
})();
