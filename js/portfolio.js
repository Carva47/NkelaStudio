/* ==========================================================================
   portfolio.js  —  PORTFÓLIO
   --------------------------------------------------------------------------
   Responsável por:
     1. Abas "Fotografia | Vídeo" (com navegação por setas do teclado)
     2. Blocos das categorias de fotografia (3 fotos de amostra + ligação à galeria)
     3. Vídeos: cartões e janela de reprodução (YouTube ou ficheiro próprio)
   As galerias completas de cada categoria ficam na página galeria.html
   (ver js/galeria.js); aqui mostramos só 3 fotos de amostra por categoria.
   ========================================================================== */

(function () {
  'use strict';

  const U = Estudio.utils;
  const fotografias = Estudio.dados.fotografias;
  const videos = Estudio.dados.videos;

  /* ----- Elementos da página que vamos usar ----- */
  const abas = Array.from(document.querySelectorAll('[role="tab"][data-aba]'));
  const gradeFotos = document.getElementById('grade-fotos');
  const gradeVideos = document.getElementById('grade-videos');

  const modalVideo = document.getElementById('modal-video');
  const modalVideoCorpo = document.getElementById('modal-video-corpo');

  /* Se a página não tiver portfólio, não fazemos nada (evita erros) */
  if (!gradeFotos || !gradeVideos) return;

  /* ======================================================================
     1. ABAS
     ====================================================================== */

  /** Mostra o painel da aba escolhida e esconde o outro */
  function ativarAba(abaAtiva) {
    abas.forEach(function (aba) {
      const ativa = aba === abaAtiva;
      aba.setAttribute('aria-selected', ativa ? 'true' : 'false');
      aba.tabIndex = ativa ? 0 : -1; // Só a aba activa recebe foco com Tab
      const painel = document.getElementById(aba.getAttribute('aria-controls'));
      if (painel) painel.hidden = !ativa;
    });
  }

  abas.forEach(function (aba, posicao) {
    aba.addEventListener('click', function () { ativarAba(aba); });

    // Setas esquerda/direita (e Home/End) mudam de aba, como em aplicações nativas
    aba.addEventListener('keydown', function (evento) {
      let destino = null;
      if (evento.key === 'ArrowRight') destino = abas[(posicao + 1) % abas.length];
      if (evento.key === 'ArrowLeft')  destino = abas[(posicao - 1 + abas.length) % abas.length];
      if (evento.key === 'Home')       destino = abas[0];
      if (evento.key === 'End')        destino = abas[abas.length - 1];
      if (destino) {
        evento.preventDefault();
        ativarAba(destino);
        destino.focus();
      }
    });
  });


  /* ======================================================================
     2. CARTÕES DAS CATEGORIAS
     ====================================================================== */

  /* Agrupa as fotos por categoria, mantendo a ordem em que aparecem em dados.js.
     Resultado: [ { nome: 'Casamentos', fotos: [...] }, { nome: 'Noivados', fotos: [...] }, ... ] */
  const categorias = [];
  fotografias.forEach(function (foto) {
    let grupo = categorias.find(function (c) { return c.nome === foto.categoria; });
    if (!grupo) {
      grupo = { nome: foto.categoria, fotos: [] };
      categorias.push(grupo);
    }
    grupo.fotos.push(foto);
  });

  /** Texto "N fotografia(s)" com o plural certo */
  function textoContagem(total) {
    return total + (total === 1 ? ' fotografia' : ' fotografias');
  }

  // Ajustes da rotação automática (explicada mais abaixo)
  const INTERVALO = 4500;   // tempo entre trocas do mesmo quadro (milissegundos)
  const DESFASE = 1500;     // atraso entre um quadro e o seguinte
  const semMovimento = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  categorias.forEach(function (categoria) {
    // Cada bloco é uma ligação (<a>) para a página da galeria dessa categoria.
    // Mostra 3 fotos de amostra: uma grande à esquerda e duas pequenas à direita.
    const amostras = categoria.fotos.slice(0, 3).map(function (foto, posicao) {
      return U.criar('span', { class: 'cartao-categoria__foto cartao-categoria__foto--' + (posicao + 1) }, [
        U.criarImagem(U.miniatura(foto.imagem), posicao === 0 ? categoria.nome : '')
      ]);
    });

    const bloco = U.criar('a', {
      class: 'cartao-categoria',
      href: 'galeria.html?categoria=' + U.slug(categoria.nome),
      'aria-label': 'Ver a galeria ' + categoria.nome + ' (' + textoContagem(categoria.fotos.length) + ')'
    }, [
      U.criar('span', { class: 'cartao-categoria__amostras' }, amostras),
      U.criar('span', { class: 'cartao-categoria__legenda' }, [
        U.criar('span', {}, [
          U.criar('h3', { class: 'cartao-categoria__titulo', texto: categoria.nome }),
          U.criar('span', { class: 'cartao-categoria__contagem', texto: textoContagem(categoria.fotos.length) })
        ]),
        U.criar('span', { class: 'cartao-categoria__ver', texto: 'Ver galeria →' })
      ])
    ]);
    gradeFotos.appendChild(bloco);
    iniciarRotacao(bloco, categoria);
  });


  /* ----- ROTAÇÃO AUTOMÁTICA DAS FOTOS DE AMOSTRA -----
     Cada um dos 3 quadros de uma categoria troca de foto sozinho, com um
     desvanecimento suave, mostrando as fotos da galeria dessa categoria.
     • Os quadros trocam em momentos diferentes (um de cada vez).
     • Só roda enquanto o bloco está visível no ecrã e o separador está aberto.
     • Quem tem "reduzir movimento" activado no sistema vê as 3 fotos fixas.
     • Usa só as miniaturas (leves) e carrega a seguinte antes de a mostrar. */
  /** Baralha uma cópia da lista (Fisher-Yates) */
  function baralhar(lista) {
    const copia = lista.slice();
    for (let i = copia.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copia[i]; copia[i] = copia[j]; copia[j] = tmp;
    }
    return copia;
  }

  function iniciarRotacao(bloco, categoria) {
    if (semMovimento || categoria.fotos.length <= 3) return;

    const quadros = bloco.querySelectorAll('.cartao-categoria__foto');
    // As 3 primeiras ficam como no início; as restantes vêm por ordem aleatória.
    const fila = categoria.fotos.slice(3);
    const proximas = baralhar(fila);
    let posicao = 0;
    let temporizadores = [];
    let aCorrer = false;

    /** Troca a foto de um quadro pela próxima da fila, com desvanecimento */
    function trocar(quadro) {
      const foto = proximas[posicao % proximas.length];
      posicao++;
      const nova = U.criarImagem(U.miniatura(foto.imagem), '');
      nova.loading = 'eager';
      nova.classList.add('cartao-categoria__entra');
      nova.addEventListener('load', function () {
        quadro.appendChild(nova);
        // Duas passagens de desenho para a transição de opacidade arrancar.
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            nova.classList.add('cartao-categoria__entra--visivel');
          });
        });
        // Passada a transição, a foto antiga sai e a nova fica como a única.
        setTimeout(function () {
          const antigas = quadro.querySelectorAll('img');
          for (let i = 0; i < antigas.length - 1; i++) antigas[i].remove();
          nova.classList.remove('cartao-categoria__entra', 'cartao-categoria__entra--visivel');
        }, 1200);
      });
      nova.src = U.miniatura(foto.imagem);
    }

    function arrancar() {
      if (aCorrer) return;
      aCorrer = true;
      quadros.forEach(function (quadro, i) {
        // Primeiro atraso escalonado; depois repete a cada INTERVALO.
        const inicio = setTimeout(function () {
          trocar(quadro);
          temporizadores.push(setInterval(function () { trocar(quadro); }, INTERVALO));
        }, INTERVALO + i * DESFASE);
        temporizadores.push(inicio);
      });
    }

    function parar() {
      temporizadores.forEach(function (t) { clearTimeout(t); clearInterval(t); });
      temporizadores = [];
      aCorrer = false;
    }

    let visivel = false;
    function actualizar() {
      if (visivel && !document.hidden) arrancar(); else parar();
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entradas) {
        visivel = entradas[0].isIntersecting;
        actualizar();
      }, { threshold: 0.25 }).observe(bloco);
    } else {
      visivel = true;
    }
    document.addEventListener('visibilitychange', actualizar);
    actualizar();
  }


  /* ======================================================================
     3. VÍDEOS: CARTÕES E JANELA DE REPRODUÇÃO
     ====================================================================== */

  videos.forEach(function (video) {
    const cartao = U.criar('button', {
      class: 'cartao-obra cartao-obra--video',
      type: 'button',
      'aria-label': 'Reproduzir vídeo: ' + video.titulo
    }, [
      U.criar('div', { class: 'cartao-obra__media' }, [
        U.criarImagem(video.imagem, video.titulo),
        U.criar('div', { class: 'cartao-obra__play' }, [
          U.criar('span', {}, [U.icone('play', 24)])
        ]),
        U.criar('div', { class: 'cartao-obra__legenda' }, [
          U.criar('p', { class: 'cartao-obra__categoria', texto: video.categoria }),
          U.criar('h3', { class: 'cartao-obra__titulo', texto: video.titulo })
        ])
      ])
    ]);
    cartao.addEventListener('click', function () { abrirVideo(video); });
    gradeVideos.appendChild(cartao);
  });

  /** Abre a janela e coloca lá o reprodutor adequado */
  function abrirVideo(video) {
    modalVideoCorpo.replaceChildren();

    if (video.youtubeId) {
      // "youtube-nocookie" é a versão do YouTube que respeita mais a privacidade
      modalVideoCorpo.appendChild(U.criar('iframe', {
        src: 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(video.youtubeId) + '?autoplay=1&rel=0',
        title: video.titulo,
        allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
        allowfullscreen: true
      }));
    } else if (video.ficheiro) {
      modalVideoCorpo.appendChild(U.criar('video', {
        src: video.ficheiro,
        controls: true,
        autoplay: true,
        playsinline: true
      }));
    } else {
      // Ainda não foi configurado um vídeo para este cartão
      modalVideoCorpo.appendChild(U.criar('p', {
        texto: 'Este vídeo ainda não está disponível. Em js/dados.js, preencha "youtubeId" ou "ficheiro" para o activar.'
      }));
    }

    U.abrirDialogo(modalVideo);
  }

  /* Ao fechar, esvaziamos o corpo: é assim que o vídeo PÁRA de tocar */
  U.ligarDialogo(modalVideo, function () {
    modalVideoCorpo.replaceChildren();
  });
})();
