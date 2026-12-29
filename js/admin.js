/* ==========================================================================
   admin.js  —  PAINEL DO ESTÚDIO (admin.html)
   --------------------------------------------------------------------------
   O que faz:
     1. Entrar com email e palavra-passe
     2. Criar uma galeria para um cliente (nome, limite de fotos e código)
     3. Carregar as fotos: cada foto é REDUZIDA aqui no navegador (miniatura
        + versão de visualização). Os originais nunca saem do computador.
     4. Ver as galerias, o estado de cada uma e as fotos que o cliente escolheu
     5. Copiar/descarregar a lista dos nomes originais das fotos escolhidas
   ========================================================================== */

(function () {
  'use strict';

  const U = Estudio.utils;
  const nuvem = Estudio.nuvem;

  const el = function (id) { return document.getElementById(id); };
  const vistaEntrada = el('ad-entrada');
  const vistaPainel = el('ad-painel');
  const vistaLista = el('ad-lista-vista');
  const vistaDetalhe = el('ad-detalhe');

  const LADO_VISUALIZACAO = 1600;  // lado maior da foto que o cliente vê (pixels)
  const LADO_MINIATURA = 480;      // lado maior da miniatura da grelha
  const QUALIDADE_VISUALIZACAO = 0.8;
  const QUALIDADE_MINIATURA = 0.72;
  const ENVIOS_EM_PARALELO = 3;

  let galeriaAtual = null;   // galeria aberta no detalhe
  let fotosAtuais = [];
  let soEscolhidas = false;

  // DIAGNÓSTICO TEMPORÁRIO: mostra na linha do nível qualquer erro de JavaScript da página
  window.addEventListener('error', function (e) {
    const q = document.getElementById('ad-quem');
    if (q) q.textContent += ' · erro: ' + e.message + ' (' + String(e.filename || '').split('/').pop() + ':' + e.lineno + ')';
  });

  let nivel = 'admin';       // nível de acesso de quem entrou (admin | gestor | assistente)

  if (nuvem.demonstracao) { el('ad-demo').hidden = false; el('ad-nivel-demo').hidden = false; }

  function formatarData(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function linkDoCliente(codigo) {
    return new URL('cliente.html', window.location.href).href.split('?')[0] + '?codigo=' + encodeURIComponent(codigo);
  }

  function copiar(texto, mensagem) {
    const feito = function () { U.mostrarAviso(mensagem); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texto).then(feito, function () { window.prompt('Copie:', texto); });
    } else {
      window.prompt('Copie:', texto);
    }
  }


  /* ======================================================================
     1. ENTRAR / SAIR
     ====================================================================== */

  const NOMES_NIVEL = { admin: 'Administrador', gestor: 'Gestor', assistente: 'Assistente' };

  function mostrarPainel() {
    // Primeiro descobre QUEM entrou (o nível decide o que se vê)
    nuvem.perfil().then(function (perfil) {
      nivel = perfil.nivel;
      vistaEntrada.hidden = true;
      vistaPainel.hidden = false;
      el('ad-quem').textContent = (perfil.nome ? perfil.nome + ' · ' : '') + NOMES_NIVEL[nivel] + ' · painel v2';
      // Só administrador e gestor criam galerias; o assistente só carrega fotos
      el('ad-novo').hidden = nivel === 'assistente';
      el('ad-codigo').value = nuvem.gerarCodigo();
      carregarLista();
      Estudio.perfilActual = perfil;   // guardado também, para o gestao.js que carregue depois
      document.dispatchEvent(new CustomEvent('admin:perfil', { detail: perfil }));
    }).catch(function (e) {
      nuvem.sair().then(function () {
        vistaPainel.hidden = true;
        vistaEntrada.hidden = false;
        el('ad-erro').textContent = e && e.tipo === 'semperfil'
          ? 'Esta conta ainda não tem acesso. Peça ao administrador para a activar.'
          : 'Não foi possível entrar. Tente outra vez.';
      });
    });
  }

  nuvem.temSessao().then(function (tem) { if (tem) mostrarPainel(); });

  el('ad-form').addEventListener('submit', function (evento) {
    evento.preventDefault();
    const erro = el('ad-erro');
    erro.textContent = '';
    const botao = evento.target.querySelector('button[type="submit"]');
    botao.disabled = true;
    nuvem.entrar(el('ad-email').value.trim(), el('ad-senha').value, el('ad-nivel').value).then(function () {
      el('ad-senha').value = '';
      mostrarPainel();
    }).catch(function (e) {
      erro.textContent = e && e.tipo === 'login' ? 'Email ou palavra-passe incorrectos.' : 'Não foi possível entrar. Tente outra vez.';
    }).then(function () { botao.disabled = false; });
  });

  el('ad-sair').addEventListener('click', function () {
    nuvem.sair().then(function () {
      vistaPainel.hidden = true;
      vistaEntrada.hidden = false;
    });
  });


  /* ======================================================================
     2. LISTA DE GALERIAS E CRIAR NOVA
     ====================================================================== */

  function carregarLista() {
    const lista = el('ad-lista');
    nuvem.listar().then(function (galerias) {
      lista.replaceChildren();
      if (!galerias.length) {
        lista.appendChild(U.criar('p', { class: 'ad-vazio', texto: 'Ainda não há galerias. Crie a primeira acima.' }));
        return;
      }
      galerias.forEach(function (g) { lista.appendChild(criarCartao(g)); });
    }).catch(function () {
      lista.replaceChildren(U.criar('p', { class: 'campo__erro', texto: 'Não foi possível carregar as galerias.' }));
    });
  }

  function criarCartao(g) {
    const enviada = g.estado === 'enviada';
    const botoes = [
      botao('Abrir', 'btn btn--primario', function () { abrirDetalhe(g); }),
      botao('Copiar link', 'btn btn--contorno', function () { copiar(linkDoCliente(g.codigo), 'Link do cliente copiado.'); })
    ];
    if (enviada && nivel !== 'assistente') {
      botoes.push(botao('Reabrir', 'btn btn--contorno', function () {
        if (window.confirm('Reabrir a escolha de ' + g.cliente + '? O cliente poderá mudar as fotos.')) {
          nuvem.reabrir(g.id).then(carregarLista);
        }
      }));
    }
    if (nivel !== 'assistente') botoes.push(botao('Apagar', 'btn btn--contorno ad-perigo', function () {
      if (window.confirm('Apagar a galeria de ' + g.cliente + ' e todas as suas fotos? Não dá para desfazer.')) {
        nuvem.apagar(g.id).then(carregarLista).catch(function () { U.mostrarAviso('Não foi possível apagar.'); });
      }
    }));

    return U.criar('article', { class: 'ad-cartao' }, [
      U.criar('div', { class: 'ad-cartao__topo' }, [
        U.criar('div', {}, [
          U.criar('h3', { texto: g.cliente }),
          U.criar('p', { class: 'ad-cartao__sub', texto: g.titulo || 'Sem título' })
        ]),
        U.criar('span', { class: 'ad-etiqueta' + (enviada ? ' ad-etiqueta--enviada' : ''),
                          texto: enviada ? 'Escolha enviada' : 'A aguardar o cliente' })
      ]),
      U.criar('p', { class: 'ad-cartao__dados' }, [
        U.criar('span', { class: 'ad-codigo', texto: g.codigo }),
        document.createTextNode(' · ' + g.escolhidas + ' de ' + g.limite + ' escolhidas · ' + g.total + ' fotos' +
          (enviada && g.enviada_em ? ' · enviada a ' + formatarData(g.enviada_em) : ''))
      ]),
      U.criar('div', { class: 'ad-cartao__botoes' }, botoes)
    ]);
  }

  function botao(texto, classe, aoClicar) {
    const b = U.criar('button', { type: 'button', class: classe, texto: texto });
    b.addEventListener('click', aoClicar);
    return b;
  }

  el('ad-novo').addEventListener('submit', function (evento) {
    evento.preventDefault();
    const erro = el('ad-novo-erro');
    erro.textContent = '';
    const cliente = el('ad-cliente').value.trim();
    const limite = Number(el('ad-limite').value);
    if (!cliente) { erro.textContent = 'Escreva o nome do cliente.'; return; }
    if (!(limite >= 1)) { erro.textContent = 'O limite de fotos tem de ser 1 ou mais.'; return; }
    const botaoCriar = evento.target.querySelector('button[type="submit"]');
    botaoCriar.disabled = true;
    nuvem.criar({
      cliente: cliente, titulo: el('ad-titulo').value.trim(), limite: limite, codigo: el('ad-codigo').value
    }).then(function (nova) {
      el('ad-cliente').value = '';
      el('ad-titulo').value = '';
      el('ad-codigo').value = nuvem.gerarCodigo();
      return nuvem.listar().then(function (todas) {
        const g = todas.find(function (x) { return x.id === nova.id; });
        if (g) abrirDetalhe(g);
      });
    }).catch(function (e) {
      erro.textContent = e && e.tipo === 'repetido' ? 'Esse código já existe. Escolha outro.'
        : e && e.tipo === 'espaco' ? e.message : 'Não foi possível criar a galeria.';
    }).then(function () { botaoCriar.disabled = false; });
  });


  /* ======================================================================
     3. DETALHE DE UMA GALERIA
     ====================================================================== */

  function abrirDetalhe(g) {
    galeriaAtual = g;
    soEscolhidas = false;
    vistaLista.hidden = true;
    vistaDetalhe.hidden = false;
    el('ad-d-titulo').textContent = g.cliente + (g.titulo ? ' — ' + g.titulo : '');
    el('ad-d-estado').textContent = '';
    window.scrollTo(0, 0);
    recarregarFotos();
  }

  el('ad-voltar').addEventListener('click', function () {
    vistaDetalhe.hidden = true;
    vistaLista.hidden = false;
    galeriaAtual = null;
    carregarLista();
  });

  function recarregarFotos() {
    return nuvem.fotos(galeriaAtual.id).then(function (fotos) {
      fotosAtuais = fotos;
      desenharDetalhe();
    }).catch(function () {
      el('ad-d-estado').textContent = 'Não foi possível carregar as fotos.';
    });
  }

  function desenharDetalhe() {
    const g = galeriaAtual;
    const escolhidas = fotosAtuais.filter(function (f) { return f.selecionada; });
    const enviada = g.estado === 'enviada';

    el('ad-d-info').textContent = 'Código ' + g.codigo + ' · ' + escolhidas.length + ' de ' + g.limite +
      ' escolhidas · ' + fotosAtuais.length + ' fotos · ' + (enviada ? 'escolha enviada' : 'a aguardar o cliente');
    el('ad-d-nota').textContent = enviada && g.observacoes ? 'Nota do cliente: ' + g.observacoes : '';
    el('ad-d-lista').hidden = !escolhidas.length;
    el('ad-d-txt').hidden = !escolhidas.length;
    el('ad-d-filtro').setAttribute('aria-pressed', soEscolhidas ? 'true' : 'false');
    el('ad-d-filtro').textContent = soEscolhidas ? 'Ver todas as fotos' : 'Ver só as escolhidas';

    const grade = el('ad-d-grade');
    grade.replaceChildren();
    const fragmento = document.createDocumentFragment();
    fotosAtuais.forEach(function (foto, i) {
      if (soEscolhidas && !foto.selecionada) return;
      const imagem = U.criarImagem(foto.miniatura, foto.nome || '');
      fragmento.appendChild(U.criar('div', { class: 'cl-foto' + (foto.selecionada ? ' cl-foto--escolhida' : '') }, [
        imagem,
        U.criar('span', { class: 'cl-foto__numero', texto: String(i + 1) }),
        U.criar('span', { class: 'ad-foto__nome', texto: foto.nome || '' }),
        foto.selecionada ? U.criar('span', { class: 'cl-foto__marca cl-foto__marca--fixa' }, [U.icone('visto', 18)]) : document.createTextNode('')
      ]));
    });
    grade.appendChild(fragmento);
    if (!fotosAtuais.length) {
      grade.appendChild(U.criar('p', { class: 'ad-vazio', texto: 'Ainda não há fotos. Use "Carregar fotos".' }));
    }
  }

  el('ad-d-link').addEventListener('click', function () {
    copiar(linkDoCliente(galeriaAtual.codigo), 'Link do cliente copiado.');
  });

  el('ad-d-filtro').addEventListener('click', function () {
    soEscolhidas = !soEscolhidas;
    desenharDetalhe();
  });

  function listaDasEscolhidas() {
    return fotosAtuais.filter(function (f) { return f.selecionada; })
      .map(function (f) { return f.nome || f.id; });
  }

  el('ad-d-lista').addEventListener('click', function () {
    copiar(listaDasEscolhidas().join('\n'), 'Lista copiada.');
  });

  el('ad-d-txt').addEventListener('click', function () {
    const linhas = ['Escolha de ' + galeriaAtual.cliente + ' (' + galeriaAtual.codigo + ')', ''].concat(listaDasEscolhidas());
    if (galeriaAtual.observacoes) linhas.push('', 'Nota do cliente: ' + galeriaAtual.observacoes);
    const blob = new Blob([linhas.join('\n')], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'escolha-' + galeriaAtual.codigo + '.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });


  /* ======================================================================
     4. CARREGAR FOTOS (reduzidas no navegador)
     ====================================================================== */

  /** Reduz uma foto para o lado maior indicado e devolve um Blob (WebP, ou JPEG se o navegador não souber WebP) */
  function reduzir(imagem, ladoMaior, qualidade) {
    const escala = Math.min(1, ladoMaior / Math.max(imagem.width, imagem.height));
    const tela = document.createElement('canvas');
    tela.width = Math.round(imagem.width * escala);
    tela.height = Math.round(imagem.height * escala);
    const c = tela.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(imagem, 0, 0, tela.width, tela.height);
    return new Promise(function (resolve, reject) {
      tela.toBlob(function (blob) {
        if (!blob) return reject(new Error('conversão'));
        if (blob.type === 'image/webp') return resolve(blob);
        tela.toBlob(function (jpeg) { jpeg ? resolve(jpeg) : reject(new Error('conversão')); }, 'image/jpeg', qualidade);
      }, 'image/webp', qualidade);
    });
  }

  function abrirImagem(ficheiro) {
    if (window.createImageBitmap) return createImageBitmap(ficheiro, { imageOrientation: 'from-image' });
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = URL.createObjectURL(ficheiro);
    });
  }

  const campoFicheiros = el('ad-ficheiros');
  campoFicheiros.addEventListener('change', function () {
    const ficheiros = Array.from(campoFicheiros.files).filter(function (f) { return /^image\//.test(f.type); });
    campoFicheiros.value = '';
    if (ficheiros.length) enviarFotos(ficheiros);
  });

  function enviarFotos(ficheiros) {
    // Ordem natural pelo nome (IMG_2 antes de IMG_10)
    ficheiros.sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); });
    const primeiraOrdem = fotosAtuais.length;
    const estado = el('ad-d-estado');
    const envio = el('ad-envio');
    const barra = el('ad-envio-barra');
    let feitas = 0, proxima = 0;
    const falhas = [];
    const galeriaId = galeriaAtual.id;

    envio.hidden = false;
    barra.style.width = '0%';
    estado.classList.remove('formulario__estado--sucesso');
    estado.textContent = 'A carregar 0 de ' + ficheiros.length + '… (não feche esta página)';

    function trabalhador() {
      if (proxima >= ficheiros.length) return Promise.resolve();
      const posicao = proxima++;
      const ficheiro = ficheiros[posicao];
      return abrirImagem(ficheiro).then(function (img) {
        return Promise.all([reduzir(img, LADO_VISUALIZACAO, QUALIDADE_VISUALIZACAO), reduzir(img, LADO_MINIATURA, QUALIDADE_MINIATURA)])
          .then(function (blobs) {
            if (img.close) img.close();
            return nuvem.adicionarFoto(galeriaId, {
              imagem: blobs[0], miniatura: blobs[1], nome: ficheiro.name, ordem: primeiraOrdem + posicao
            });
          });
      }).catch(function (e) {
        falhas.push(ficheiro.name + (e && e.tipo === 'espaco' ? ' (sem espaço)' : ''));
      }).then(function () {
        feitas++;
        barra.style.width = Math.round(feitas / ficheiros.length * 100) + '%';
        estado.textContent = 'A carregar ' + feitas + ' de ' + ficheiros.length + '… (não feche esta página)';
        return trabalhador();
      });
    }

    const trabalhadores = [];
    for (let i = 0; i < Math.min(ENVIOS_EM_PARALELO, ficheiros.length); i++) trabalhadores.push(trabalhador());
    Promise.all(trabalhadores).then(function () {
      envio.hidden = true;
      const ok = ficheiros.length - falhas.length;
      estado.textContent = ok + ' fotos carregadas.' + (falhas.length ? ' Falharam: ' + falhas.join(', ') + '.' : '');
      if (!falhas.length) estado.classList.add('formulario__estado--sucesso');
      return recarregarFotos();
    });
  }
})();
