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
     pelo EmailJS (ou, se não estiver configurado, pelo FormSubmit). Config em config.js.
     ---------------------------------------------------------------------- */
  const botao = formulario.querySelector('button[type="submit"]');

  /** Faz o pedido de envio ao serviço certo e devolve uma Promise */
  function pedirEnvio(dados) {
    const cfg = config.formulario;
    const eEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.contacto);

    // Link de WhatsApp quando o cliente deixou um telefone
    let linkWhatsapp = '';
    if (!eEmail) {
      let numero = dados.contacto.replace(/\D/g, '');
      if (numero.length === 9) numero = '244' + numero; // número angolano sem indicativo
      linkWhatsapp = 'https://wa.me/' + numero;
    }

    const ej = cfg.emailjs || {};
    if (ej.serviceId && ej.templateId && ej.chavePublica) {
      // --- EmailJS: o remetente aparece com o NOME DO CLIENTE; "Responder" vai para o email dele ---
      return fetch('https://api.emailjs.com/api/v1.0/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: ej.serviceId,
          template_id: ej.templateId,
          user_id: ej.chavePublica,
          template_params: {
            to_email: cfg.emailDestino,
            from_name: dados.nome,
            // Sem email do cliente, "Responder" volta ao próprio estúdio (e usa-se o link de WhatsApp)
            reply_to: eEmail ? dados.contacto : cfg.emailDestino,
            contacto: dados.contacto,
            whatsapp: linkWhatsapp || '—',
            mensagem: dados.mensagem,
            assunto: cfg.assunto
          }
        })
      }).then(function (resposta) {
        if (!resposta.ok) throw new Error('Resposta ' + resposta.status);
      });
    }

    // --- Alternativa: FormSubmit (remetente "FormSubmit") ---
    const extra = eEmail ? { email: dados.contacto } : { 'Responder por WhatsApp': linkWhatsapp };
    return fetch('https://formsubmit.co/ajax/' + encodeURIComponent(cfg.emailDestino), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(Object.assign({
        _subject: cfg.assunto,
        _template: 'table',
        _captcha: 'false',
        Nome: dados.nome,
        Contacto: dados.contacto,
        Mensagem: dados.mensagem
      }, extra))
    }).then(function (resposta) {
      if (!resposta.ok) throw new Error('Resposta ' + resposta.status);
      return resposta.json();
    }).then(function (resultado) {
      if (String(resultado.success) !== 'true') throw new Error(resultado.message || 'Falhou');
    });
  }

  function enviarMensagem(dados) {
    if (!(config.formulario && config.formulario.emailDestino)) {
      mostrarEstado('De momento não é possível enviar mensagens por aqui. Use os contactos ao lado.', false);
      return;
    }

    botao.disabled = true;
    mostrarEstado('A enviar…', false);

    pedirEnvio(dados)
      .then(function () {
        mostrarEstado('Mensagem enviada. Obrigado! Responderemos em breve.', true);
        formulario.reset();
      })
      .catch(function () {
        mostrarEstado('Não foi possível enviar agora. Tente de novo ou fale connosco pelo WhatsApp.', false);
      })
      .finally(function () { botao.disabled = false; });
  }
})();
