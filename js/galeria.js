/* ==========================================================================
   galeria.js  —  PÁGINA DA GALERIA (galeria.html)
   --------------------------------------------------------------------------
   Responsável por:
     1. Descobrir a categoria pelo endereço (?categoria=casamentos)
     2. Desenhar o título, os atalhos das outras categorias e a grelha de fotos
     3. Lightbox: ampliar uma foto, navegar com setas/teclado/deslize no telemóvel
   As fotos vêm de js/dados.js. As miniaturas (leves) ficam em
   img/portfolio/miniaturas/ e a foto grande só carrega ao ampliar.
   ========================================================================== */

(function () {
  'use strict';

  const U = Estudio.utils;
  const fotografias = Estudio.dados.fotografias;

  const titulo = document.getElementById('galeria-titulo');
  const contagem = document.getElementById('galeria-contagem');
  const atalhos = document.getElementById('galeria-categorias');
  const grade = document.getElementById('galeria-grade');

  const lightbox = document.getElementById('lightbox');
  const lbImagem = document.getElementById('lightbox-imagem');
  const lbTitulo = document.getElementById('lightbox-titulo');
  const lbCategoria = document.getElementById('lightbox-categoria');
  const lbContador = document.getElementById('lightbox-contador');

  /* ======================================================================
     1. CATEGORIAS E CATEGORIA ACTUAL
     ====================================================================== */

  /* Agrupa as fotos por categoria, pela ordem de dados.js */
  const categorias = [];
  fotografias.forEach(function (foto) {
    let grupo = categorias.find(function (c) { return c.nome === foto.categoria; });
    if (!grupo) {
      grupo = { nome: foto.categoria, slug: U.slug(foto.categoria), fotos: [] };
      categorias.push(grupo);
    }
    grupo.fotos.push(foto);
  });

  function textoContagem(total) {
    return total + (total === 1 ? ' fotografia' : ' fotografias');
  }

  /* Categoria pedida no endereço; se não existir, usa a primeira */
  const pedida = new URLSearchParams(window.location.search).get('categoria');
  const actual = categorias.find(function (c) { return c.slug === pedida; }) || categorias[0];
  const fotos = actual.fotos;
  let indiceAtual = 0;

  /* ======================================================================
     2. DESENHO DA PÁGINA
     ====================================================================== */

  document.title = actual.nome + ' | Galeria | ' + (window.ESTUDIO_CONFIG.nome || 'Estúdio');
  titulo.textContent = actual.nome;
  contagem.textContent = textoContagem(fotos.length);

  /* Atalhos: a categoria actual fica marcada */
  categorias.forEach(function (categoria) {
    const ligacao = U.criar('a', {
      class: 'filtro',
      href: 'galeria.html?categoria=' + categoria.slug,
      'aria-pressed': categoria === actual ? 'true' : 'false',
      texto: categoria.nome
    });
    if (categoria === actual) ligacao.setAttribute('aria-current', 'page');
    atalhos.appendChild(ligacao);
  });

  /* Grelha: um botão por foto (funciona com rato, toque e teclado).
     Para o site continuar leve com centenas de fotos, a grelha é desenhada
     por partes: mostra LOTE fotos e, quando o visitante se aproxima do fim,
     junta as LOTE seguintes. Só se descarrega o que realmente se vê.
     (A ampliação continua a poder passar por TODAS as fotos da categoria.) */
  const LOTE = 24;
  let desenhadas = 0;

  function desenharMais() {
    const fim = Math.min(desenhadas + LOTE, fotos.length);
    const fragmento = document.createDocumentFragment();
    for (let posicao = desenhadas; posicao < fim; posicao++) {
      fragmento.appendChild(criarMiniatura(fotos[posicao], posicao));
    }
    grade.appendChild(fragmento);
    desenhadas = fim;
    if (desenhadas >= fotos.length) pararDeVigiar();
  }

  function criarMiniatura(foto, posicao) {
    const miniatura = U.criar('button', {
      class: 'galeria__foto',
      type: 'button',
      'aria-label': 'Ampliar: ' + foto.titulo
    }, [ U.criarImagem(U.miniatura(foto.imagem), foto.titulo) ]);
    miniatura.addEventListener('click', function () { abrirLightbox(posicao); });
    return miniatura;
  }

  /* Sentinela: um elemento invisível logo a seguir à grelha. Quando entra
     (ou está perto de entrar) no ecrã, desenha o lote seguinte. */
  const sentinela = U.criar('div', { class: 'galeria__fim', 'aria-hidden': 'true' });
  sentinela.style.height = '1px';
  grade.parentNode.insertBefore(sentinela, grade.nextSibling);

  let vigia = null;
  function pararDeVigiar() {
    if (vigia) vigia.disconnect();
    sentinela.remove();
  }

  desenharMais();
  if ('IntersectionObserver' in window) {
    vigia = new IntersectionObserver(function (entradas) {
      if (entradas[0].isIntersecting && desenhadas < fotos.length) desenharMais();
    }, { rootMargin: '900px 0px' }); // começa a carregar um pouco antes de chegar ao fim
    vigia.observe(sentinela);
  } else {
    // Navegadores muito antigos: desenha tudo de uma vez
    while (desenhadas < fotos.length) desenharMais();
  }


  /* ======================================================================
     3. LIGHTBOX (foto ampliada)
     ====================================================================== */

  /** Mostra a foto na posição indicada (volta ao início/fim se passar) */
  function mostrarNoLightbox(posicao) {
    const total = fotos.length;
    indiceAtual = (posicao + total) % total; // O "%" faz a volta ao chegar ao fim
    const foto = fotos[indiceAtual];

    lbImagem.src = foto.imagem;
    lbImagem.alt = foto.titulo;
    lbTitulo.textContent = foto.titulo;
    lbCategoria.textContent = foto.categoria;
    lbContador.textContent = (indiceAtual + 1) + ' / ' + total;

    // Pré-carrega a foto seguinte para a passagem ser instantânea
    new Image().src = fotos[(indiceAtual + 1) % total].imagem;
  }

  function abrirLightbox(posicao) {
    mostrarNoLightbox(posicao);
    U.abrirDialogo(lightbox);
  }

  U.ligarDialogo(lightbox);

  document.getElementById('lightbox-anterior').addEventListener('click', function () {
    mostrarNoLightbox(indiceAtual - 1);
  });
  document.getElementById('lightbox-seguinte').addEventListener('click', function () {
    mostrarNoLightbox(indiceAtual + 1);
  });

  /* Teclado: setas esquerda/direita mudam de foto (Esc fecha, nativo do <dialog>) */
  lightbox.addEventListener('keydown', function (evento) {
    if (evento.key === 'ArrowLeft')  mostrarNoLightbox(indiceAtual - 1);
    if (evento.key === 'ArrowRight') mostrarNoLightbox(indiceAtual + 1);
  });

  /* Telemóvel: deslizar o dedo para o lado muda de foto */
  let toqueInicioX = null;
  lightbox.addEventListener('touchstart', function (evento) {
    toqueInicioX = evento.changedTouches[0].clientX;
  }, { passive: true });
  lightbox.addEventListener('touchend', function (evento) {
    if (toqueInicioX === null) return;
    const diferenca = evento.changedTouches[0].clientX - toqueInicioX;
    toqueInicioX = null;
    if (Math.abs(diferenca) < 50) return; // Movimento pequeno demais: ignora
    mostrarNoLightbox(indiceAtual + (diferenca < 0 ? 1 : -1));
  }, { passive: true });
})();
