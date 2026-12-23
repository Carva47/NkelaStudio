/* ==========================================================================
   cliente.js  —  ÁREA DO CLIENTE (cliente.html)
   --------------------------------------------------------------------------
   O que faz:
     1. Pede o código e abre a galeria desse cliente (via js/nuvem.js)
     2. Mostra as fotos em grelha (por partes, para ser leve)
     3. Ampliação com ZOOM (roda do rato, beliscão, botões +/−) e arrastar
     4. O cliente marca as fotos que quer, até ao limite definido pelo estúdio
        (cada marca é guardada logo)
     5. "Enviar escolha": fecha a selecção e avisa o estúdio por email
     6. Protecções contra cópia (ver bloco 7; nenhum site consegue impedir
        uma captura de ecrã a 100%, mas isto dificulta bastante)
   ========================================================================== */

(function () {
  'use strict';

  const U = Estudio.utils;
  const nuvem = Estudio.nuvem;
  const config = window.ESTUDIO_CONFIG;

  const el = function (id) { return document.getElementById(id); };
  const entrada = el('cl-entrada');
  const vistaGaleria = el('cl-galeria');
  const formulario = el('cl-form');
  const campoCodigo = el('cl-codigo');
  const erroCodigo = el('cl-erro');
  const botaoEntrar = el('cl-entrar');
  const grade = el('cl-grade');
  const contador = el('cl-contador');
  const progresso = el('cl-progresso');
  const botaoFinalizar = el('cl-finalizar');
  const aviso = el('cl-aviso');

  let codigo = '';         // código usado para entrar
  let galeria = null;      // { cliente, titulo, limite, estado, fotos[] }
  let escolhidas = 0;      // quantas fotos estão marcadas
  const celulas = new Map(); // id da foto → { foto, celula, botaoMarca }
  let ocupado = false;     // evita dois pedidos de marcação ao mesmo tempo

  if (nuvem.demonstracao) el('cl-demo').hidden = false;


  /* ======================================================================
     1. ENTRAR COM O CÓDIGO
     ====================================================================== */

  const MENSAGENS = {
    codigo: 'Código não encontrado. Confirme o código que o estúdio lhe enviou.',
    rede: 'Sem ligação. Verifique a internet e tente outra vez.',
    outro: 'Algo correu mal. Tente outra vez daqui a pouco.'
  };

  function mensagemDeErro(e) {
    return MENSAGENS[e && e.tipo] || MENSAGENS.outro;
  }

  formulario.addEventListener('submit', function (evento) {
    evento.preventDefault();
    abrirGaleria(campoCodigo.value);
  });

  function abrirGaleria(texto) {
    const limpo = nuvem.limparCodigo(texto);
    erroCodigo.textContent = '';
    campoCodigo.removeAttribute('aria-invalid');
    if (!limpo) {
      erroCodigo.textContent = 'Escreva o seu código.';
      campoCodigo.setAttribute('aria-invalid', 'true');
      return;
    }
    botaoEntrar.disabled = true;
    botaoEntrar.textContent = 'A abrir…';
    nuvem.abrir(limpo).then(function (dados) {
      codigo = limpo;
      try { sessionStorage.setItem('nk_codigo', limpo); } catch (e) { /* sem memória */ }
      desenharGaleria(dados);
    }).catch(function (e) {
      erroCodigo.textContent = mensagemDeErro(e);
      campoCodigo.setAttribute('aria-invalid', 'true');
    }).then(function () {
      botaoEntrar.disabled = false;
      botaoEntrar.textContent = 'Ver as minhas fotos';
    });
  }


  /* ======================================================================
     2. GRELHA DE FOTOS (por partes)
     ====================================================================== */

  const LOTE = 30;
  let desenhadas = 0;
  let vigia = null;
  let sentinela = null;

  function desenharGaleria(dados) {
    galeria = dados;
    escolhidas = dados.fotos.filter(function (f) { return f.selecionada; }).length;
    celulas.clear();
    grade.replaceChildren();
    desenhadas = 0;

    el('cl-cliente').textContent = dados.cliente;
    el('cl-titulo-galeria').textContent = dados.titulo || 'As suas fotografias';
    document.title = (dados.titulo || 'As suas fotografias') + ' | ' + (config.nome || 'Estúdio');
    entrada.hidden = true;
    vistaGaleria.hidden = false;
    window.scrollTo(0, 0);

    actualizarContador();
    actualizarEstado();

    if (vigia) vigia.disconnect();
    if (sentinela) sentinela.remove();
    sentinela = U.criar('div', { 'aria-hidden': 'true' });
    sentinela.style.height = '1px';
    grade.parentNode.insertBefore(sentinela, grade.nextSibling);

    desenharMais();
    if ('IntersectionObserver' in window) {
      vigia = new IntersectionObserver(function (entradas) {
        if (entradas[0].isIntersecting && desenhadas < galeria.fotos.length) desenharMais();
      }, { rootMargin: '900px 0px' });
      vigia.observe(sentinela);
    } else {
      while (desenhadas < galeria.fotos.length) desenharMais();
    }
  }

  function desenharMais() {
    const fim = Math.min(desenhadas + LOTE, galeria.fotos.length);
    const fragmento = document.createDocumentFragment();
    for (let i = desenhadas; i < fim; i++) fragmento.appendChild(criarCelula(galeria.fotos[i], i));
    grade.appendChild(fragmento);
    desenhadas = fim;
    if (desenhadas >= galeria.fotos.length && vigia) vigia.disconnect();
  }

  function criarCelula(foto, posicao) {
    const imagem = U.criarImagem(foto.miniatura, '');
    imagem.draggable = false;

    const abrir = U.criar('button', {
      class: 'cl-foto__abrir', type: 'button', 'aria-label': 'Ampliar a foto ' + (posicao + 1)
    });
    abrir.addEventListener('click', function () { abrirVisor(posicao); });

    const marca = U.criar('button', {
      class: 'cl-foto__marca', type: 'button', 'aria-pressed': 'false', 'aria-label': 'Escolher a foto ' + (posicao + 1)
    }, [U.icone('visto', 18)]);
    marca.addEventListener('click', function () { alternar(foto); });

    const numero = U.criar('span', { class: 'cl-foto__numero', texto: String(posicao + 1) });
    const celula = U.criar('div', { class: 'cl-foto' }, [imagem, abrir, numero, marca]);
    celulas.set(foto.id, { celula: celula, marca: marca });
    pintar(foto);
    return celula;
  }

  /** Mostra se a foto está escolhida (contorno dourado + visto) */
  function pintar(foto) {
    const c = celulas.get(foto.id);
    if (!c) return;
    c.celula.classList.toggle('cl-foto--escolhida', foto.selecionada);
    c.marca.setAttribute('aria-pressed', foto.selecionada ? 'true' : 'false');
    c.marca.setAttribute('aria-label', (foto.selecionada ? 'Remover da escolha a foto ' : 'Escolher a foto ') + (galeria.fotos.indexOf(foto) + 1));
  }


  /* ======================================================================
     3. ESCOLHER / REMOVER UMA FOTO
     ====================================================================== */

  function actualizarContador() {
    contador.textContent = escolhidas + ' / ' + galeria.limite;
    progresso.style.width = Math.min(100, (escolhidas / galeria.limite) * 100) + '%';
    vistaGaleria.classList.toggle('cl-galeria--cheia', escolhidas >= galeria.limite);
  }

  /** Estado "enviada": tudo fica só para ver */
  function actualizarEstado() {
    const fechada = galeria.estado !== 'aberta';
    vistaGaleria.classList.toggle('cl-galeria--fechada', fechada);
    botaoFinalizar.hidden = fechada;
    aviso.hidden = !fechada;
    if (fechada) {
      aviso.textContent = 'A sua escolha já foi enviada ao estúdio. Se precisar de mudar alguma foto, fale connosco pelo WhatsApp.';
    }
  }

  function alternar(foto) {
    if (galeria.estado !== 'aberta' || ocupado) return Promise.resolve();
    const marcar = !foto.selecionada;
    if (marcar && escolhidas >= galeria.limite) {
      U.mostrarAviso('Já escolheu as ' + galeria.limite + ' fotos. Retire uma para escolher outra.');
      return Promise.resolve();
    }
    ocupado = true;
    // Mostra já a mudança; se falhar, volta atrás.
    foto.selecionada = marcar;
    escolhidas += marcar ? 1 : -1;
    pintar(foto); actualizarContador(); actualizarBotaoVisor();

    return nuvem.marcar(codigo, foto.id, marcar).then(function (total) {
      escolhidas = total;
    }).catch(function (e) {
      foto.selecionada = !marcar;
      escolhidas += marcar ? -1 : 1;
      if (e && e.tipo === 'limite') U.mostrarAviso('Já escolheu o máximo de fotos.');
      else if (e && e.tipo === 'fechada') { galeria.estado = 'enviada'; actualizarEstado(); }
      else U.mostrarAviso('Não foi possível guardar. Tente outra vez.');
    }).then(function () {
      ocupado = false;
      pintar(foto); actualizarContador(); actualizarBotaoVisor();
    });
  }


  /* ======================================================================
     4. ENVIAR A ESCOLHA
     ====================================================================== */

  const dialogoConfirmar = el('cl-confirmar');
  U.ligarDialogo(dialogoConfirmar);
  const confirmarErro = el('cl-confirmar-erro');
  const confirmarOk = el('cl-confirmar-ok');

  botaoFinalizar.addEventListener('click', function () {
    if (escolhidas < 1) { U.mostrarAviso('Escolha pelo menos uma foto.'); return; }
    const faltam = galeria.limite - escolhidas;
    el('cl-confirmar-texto').textContent = 'Escolheu ' + escolhidas + ' de ' + galeria.limite + ' fotos.' +
      (faltam > 0 ? ' Ainda pode escolher mais ' + faltam + '.' : '') +
      ' Depois de enviar, já não poderá mudar.';
    confirmarErro.textContent = '';
    U.abrirDialogo(dialogoConfirmar);
  });

  el('cl-confirmar-form').addEventListener('submit', function (evento) {
    evento.preventDefault();
    const notas = el('cl-notas').value.trim();
    confirmarOk.disabled = true;
    confirmarOk.textContent = 'A enviar…';
    nuvem.finalizar(codigo, notas).then(function () {
      galeria.estado = 'enviada';
      actualizarEstado();
      dialogoConfirmar.close();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      avisarEstudio(notas);
    }).catch(function (e) {
      confirmarErro.textContent = e && e.tipo === 'fechada'
        ? 'Esta escolha já tinha sido enviada.' : 'Não foi possível enviar. Tente outra vez.';
    }).then(function () {
      confirmarOk.disabled = false;
      confirmarOk.textContent = 'Enviar escolha';
    });
  });

  /** Avisa o estúdio por email (EmailJS, o mesmo do formulário de contacto). Se falhar, não faz mal:
      a escolha já está guardada e aparece no painel do estúdio. */
  function avisarEstudio(notas) {
    const cfg = config.formulario || {};
    const ej = cfg.emailjs || {};
    if (!(ej.serviceId && ej.templateId && ej.chavePublica) || nuvem.demonstracao) return;
    fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: ej.serviceId,
        template_id: ej.templateId,
        user_id: ej.chavePublica,
        template_params: {
          to_email: cfg.emailDestino,
          from_name: galeria.cliente + ' (área do cliente)',
          reply_to: cfg.emailDestino,
          contacto: 'Código ' + codigo,
          whatsapp: '—',
          mensagem: galeria.cliente + ' terminou a escolha de fotos: ' + escolhidas + ' de ' + galeria.limite + '.' +
            (notas ? '\n\nNota do cliente: ' + notas : '') +
            '\n\nVeja as fotos escolhidas no painel: admin.html',
          assunto: 'Escolha de fotos concluída — ' + galeria.cliente
        }
      })
    }).catch(function () { /* sem problema */ });
  }


  /* ======================================================================
     5. FOTO AMPLIADA, COM ZOOM
     A foto é desenhada num <canvas> (não numa <img>): assim não há
     "guardar imagem" no botão direito nem endereço da foto à vista.
     ====================================================================== */

  const visor = el('cl-visor');
  const palco = el('cl-palco');
  const tela = el('cl-tela');
  const ctx = tela.getContext('2d');
  const estadoVisor = el('cl-visor-estado');
  const botaoEscolher = el('cl-escolher');

  let indice = 0;          // foto aberta no visor
  let imagemAtual = null;  // ImageBitmap/Image desenhada
  let zoom = 1;            // 1 = foto inteira a caber no ecrã
  let tx = 0, ty = 0;      // deslocação (em pixels do ecrã)
  const ZOOM_MAX = 4;
  const cache = new Map(); // url → Promise da imagem (guarda poucas)

  U.ligarDialogo(visor, function () { imagemAtual = null; });

  /** Descarrega a foto e devolve-a pronta a desenhar */
  function carregarImagem(url) {
    if (cache.has(url)) return cache.get(url);
    const promessa = fetch(url).then(function (r) {
      if (!r.ok) throw new Error('erro');
      return r.blob();
    }).then(function (blob) {
      return window.createImageBitmap ? createImageBitmap(blob) : new Promise(function (ok, falha) {
        const img = new Image();
        img.onload = function () { ok(img); };
        img.onerror = falha;
        img.src = URL.createObjectURL(blob);
      });
    });
    cache.set(url, promessa);
    promessa.catch(function () { cache.delete(url); });
    if (cache.size > 6) cache.delete(cache.keys().next().value); // esquece a mais antiga
    return promessa;
  }

  function abrirVisor(posicao) {
    indice = posicao;
    U.abrirDialogo(visor);
    mostrarNoVisor();
  }

  function mostrarNoVisor() {
    const total = galeria.fotos.length;
    indice = (indice + total) % total;
    const foto = galeria.fotos[indice];
    el('cl-visor-contagem').textContent = (indice + 1) + ' / ' + total;
    imagemAtual = null;
    zoom = 1; tx = 0; ty = 0;
    desenhar();
    estadoVisor.textContent = 'A carregar…';
    estadoVisor.hidden = false;
    actualizarBotaoVisor();

    const pedida = foto;
    carregarImagem(foto.imagem).then(function (img) {
      if (galeria.fotos[indice] !== pedida) return; // o cliente já passou para outra
      imagemAtual = img;
      estadoVisor.hidden = true;
      desenhar();
    }).catch(function () {
      estadoVisor.textContent = 'Não foi possível carregar esta foto.';
    });
    // Pré-carrega a seguinte
    carregarImagem(galeria.fotos[(indice + 1) % total].imagem).catch(function () {});
  }

  function actualizarBotaoVisor() {
    if (!galeria) return;
    const foto = galeria.fotos[indice];
    if (!foto) return;
    const fechada = galeria.estado !== 'aberta';
    const cheia = !foto.selecionada && escolhidas >= galeria.limite;
    botaoEscolher.disabled = fechada || cheia;
    botaoEscolher.setAttribute('aria-pressed', foto.selecionada ? 'true' : 'false');
    botaoEscolher.classList.toggle('btn--contorno', foto.selecionada);
    botaoEscolher.classList.toggle('btn--primario', !foto.selecionada);
    botaoEscolher.textContent = fechada
      ? (foto.selecionada ? 'Foto escolhida' : 'Escolha já enviada')
      : foto.selecionada ? 'Remover da escolha'
      : cheia ? 'Limite atingido (' + galeria.limite + ')'
      : 'Escolher esta foto';
  }

  botaoEscolher.addEventListener('click', function () { alternar(galeria.fotos[indice]); });
  el('cl-anterior').addEventListener('click', function () { indice--; mostrarNoVisor(); });
  el('cl-seguinte').addEventListener('click', function () { indice++; mostrarNoVisor(); });
  el('cl-mais').addEventListener('click', function () { aproximar(1.4, null); });
  el('cl-menos').addEventListener('click', function () { aproximar(1 / 1.4, null); });

  /* --- Desenho no canvas --- */
  function medidas() {
    const r = palco.getBoundingClientRect();
    return { w: r.width, h: r.height };
  }

  /** Mantém a foto dentro dos limites ao arrastar/aproximar */
  function limitar(m, larg, alt) {
    const maxX = Math.max(0, (larg - m.w) / 2);
    const maxY = Math.max(0, (alt - m.h) / 2);
    tx = Math.max(-maxX, Math.min(maxX, tx));
    ty = Math.max(-maxY, Math.min(maxY, ty));
  }

  function desenhar() {
    const m = medidas();
    if (!m.w || !m.h) return;
    const dpr = window.devicePixelRatio || 1;
    if (tela.width !== Math.round(m.w * dpr) || tela.height !== Math.round(m.h * dpr)) {
      tela.width = Math.round(m.w * dpr);
      tela.height = Math.round(m.h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, m.w, m.h);
    if (!imagemAtual) return;
    const base = Math.min(m.w / imagemAtual.width, m.h / imagemAtual.height);
    const larg = imagemAtual.width * base * zoom;
    const alt = imagemAtual.height * base * zoom;
    limitar(m, larg, alt);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imagemAtual, m.w / 2 + tx - larg / 2, m.h / 2 + ty - alt / 2, larg, alt);
  }

  window.addEventListener('resize', function () { if (visor.open) desenhar(); });
  if (window.ResizeObserver) new ResizeObserver(function () { if (visor.open) desenhar(); }).observe(palco);

  /** Aproxima/afasta em torno de um ponto (ou do centro) */
  function aproximar(factor, ponto) {
    const m = medidas();
    const novo = Math.max(1, Math.min(ZOOM_MAX, zoom * factor));
    const razao = novo / zoom;
    // Ponto de referência relativo ao centro do palco
    const px = ponto ? ponto.x - m.w / 2 : 0;
    const py = ponto ? ponto.y - m.h / 2 : 0;
    tx = px - (px - tx) * razao;
    ty = py - (py - ty) * razao;
    zoom = novo;
    if (zoom === 1) { tx = 0; ty = 0; }
    desenhar();
  }

  function pontoNoPalco(evento) {
    const r = palco.getBoundingClientRect();
    return { x: evento.clientX - r.left, y: evento.clientY - r.top };
  }

  palco.addEventListener('wheel', function (evento) {
    evento.preventDefault();
    aproximar(evento.deltaY < 0 ? 1.15 : 1 / 1.15, pontoNoPalco(evento));
  }, { passive: false });

  palco.addEventListener('dblclick', function (evento) {
    if (zoom > 1) { zoom = 1; tx = 0; ty = 0; desenhar(); }
    else aproximar(2.5, pontoNoPalco(evento));
  });

  /* Arrastar com 1 dedo/rato, beliscar com 2 dedos; deslizar para mudar de foto quando não há zoom */
  const ponteiros = new Map();
  let distanciaInicial = 0, zoomInicial = 1, inicioX = 0, moveuMuito = false;

  tela.addEventListener('pointerdown', function (evento) {
    tela.setPointerCapture(evento.pointerId);
    ponteiros.set(evento.pointerId, { x: evento.clientX, y: evento.clientY });
    inicioX = evento.clientX; moveuMuito = false;
    if (ponteiros.size === 2) {
      const [a, b] = Array.from(ponteiros.values());
      distanciaInicial = Math.hypot(a.x - b.x, a.y - b.y);
      zoomInicial = zoom;
    }
  });

  tela.addEventListener('pointermove', function (evento) {
    const anterior = ponteiros.get(evento.pointerId);
    if (!anterior) return;
    const atual = { x: evento.clientX, y: evento.clientY };
    if (ponteiros.size === 2) {
      ponteiros.set(evento.pointerId, atual);
      const [a, b] = Array.from(ponteiros.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (distanciaInicial > 0) {
        const alvo = Math.max(1, Math.min(ZOOM_MAX, zoomInicial * dist / distanciaInicial));
        const r = palco.getBoundingClientRect();
        aproximar(alvo / zoom, { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top });
      }
      return;
    }
    if (zoom > 1) {
      tx += atual.x - anterior.x;
      ty += atual.y - anterior.y;
      desenhar();
    }
    if (Math.abs(atual.x - inicioX) > 8) moveuMuito = true;
    ponteiros.set(evento.pointerId, atual);
  });

  function largarPonteiro(evento) {
    const existia = ponteiros.delete(evento.pointerId);
    if (existia && ponteiros.size === 0 && zoom === 1 && moveuMuito && evento.type === 'pointerup') {
      const dx = evento.clientX - inicioX;
      if (Math.abs(dx) > 60) { indice += dx < 0 ? 1 : -1; mostrarNoVisor(); }
    }
  }
  tela.addEventListener('pointerup', largarPonteiro);
  tela.addEventListener('pointercancel', largarPonteiro);

  /* Teclado: setas mudam de foto, + e − fazem zoom, Enter/E escolhe */
  document.addEventListener('keydown', function (evento) {
    if (!visor.open) return;
    if (evento.key === 'ArrowLeft') { indice--; mostrarNoVisor(); }
    else if (evento.key === 'ArrowRight') { indice++; mostrarNoVisor(); }
    else if (evento.key === '+' || evento.key === '=') aproximar(1.4, null);
    else if (evento.key === '-') aproximar(1 / 1.4, null);
  });


  /* ======================================================================
     6. ENTRADA AUTOMÁTICA (link com código) E VOLTAR A ENTRAR
     ====================================================================== */

  (function arrancar() {
    const param = new URLSearchParams(window.location.search).get('codigo');
    let guardado = '';
    try { guardado = sessionStorage.getItem('nk_codigo') || ''; } catch (e) { /* sem memória */ }
    const inicial = param || guardado;
    if (inicial) {
      campoCodigo.value = nuvem.limparCodigo(inicial);
      abrirGaleria(inicial);
    }
  })();


  /* ======================================================================
     7. PROTECÇÕES CONTRA CÓPIA
     Nenhum site consegue impedir uma captura de ecrã (sobretudo no telemóvel).
     O que fazemos para dificultar:
       • as fotos só existem em tamanho reduzido (os originais nunca saem do estúdio);
       • sem botão de descarregar; sem "guardar imagem" nem arrastar;
       • a foto ampliada é desenhada num canvas, sem endereço à vista;
       • ao sair da janela ou carregar em "Print Screen", as fotos escondem-se;
       • ao imprimir, a página fica vazia.
     ====================================================================== */

  function galeriaVisivel() { return !vistaGaleria.hidden; }
  function emCampoDeTexto(alvo) { return alvo && /^(INPUT|TEXTAREA)$/.test(alvo.tagName); }

  ['contextmenu', 'dragstart', 'copy', 'cut'].forEach(function (nome) {
    document.addEventListener(nome, function (evento) {
      if (galeriaVisivel() && !emCampoDeTexto(evento.target)) evento.preventDefault();
    });
  });

  let temporizadorOculto = null;
  function esconder(ms) {
    document.body.classList.add('cl-oculto');
    clearTimeout(temporizadorOculto);
    if (ms) temporizadorOculto = setTimeout(mostrar, ms);
  }
  function mostrar() {
    clearTimeout(temporizadorOculto);
    document.body.classList.remove('cl-oculto');
  }

  document.addEventListener('keydown', function (evento) {
    if (!galeriaVisivel() || emCampoDeTexto(evento.target)) return;
    if (evento.key === 'PrintScreen' || evento.key === 'Snapshot') {
      try { navigator.clipboard.writeText(' '); } catch (e) { /* sem permissão */ }
      esconder(1500);
    }
    if ((evento.ctrlKey || evento.metaKey) && /^[spuc]$/i.test(evento.key)) evento.preventDefault();
  });

  window.addEventListener('blur', function () { if (galeriaVisivel()) esconder(0); });
  window.addEventListener('focus', mostrar);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && galeriaVisivel()) esconder(0); else mostrar();
  });
})();
