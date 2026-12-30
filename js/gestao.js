/* ==========================================================================
   gestao.js  —  GESTÃO DO ESTÚDIO (separadores do admin.html)
   --------------------------------------------------------------------------
   Trabalha em conjunto com admin.js. Quando alguém entra, o admin.js avisa
   (evento "admin:perfil") e este ficheiro monta os separadores que esse
   NÍVEL DE ACESSO pode ver:

     Administrador → Galerias, Serviços (com dinheiro), Despesas,
                     Relatórios completos e Equipa
     Gestor        → Galerias, Serviços (SEM valores) e Relatórios só de contagens
     Assistente    → apenas Galerias (ver e carregar fotos)

   IMPORTANTE: esconder botões é só conforto. Quem protege mesmo os dados é
   a base de dados (regras no supabase/painel.sql): um gestor nunca recebe
   valores nem pagamentos, mesmo que mexa no código do navegador.
   ========================================================================== */

(function () {
  'use strict';

  const U = Estudio.utils;
  const nuvem = Estudio.nuvem;
  const cfg = (window.ESTUDIO_CONFIG && window.ESTUDIO_CONFIG.painel) || {};
  const CATEGORIAS = cfg.categoriasDespesa || ['Outros'];
  const MOEDA = cfg.moeda || 'Kz';
  const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  const el = function (id) { return document.getElementById(id); };

  // Que separadores vê cada nível
  const SEPARADORES = {
    admin: ['galerias', 'servicos', 'despesas', 'relatorios', 'equipa'],
    gestor: ['galerias', 'servicos', 'relatorios'],
    assistente: ['galerias']
  };

  let nivel = 'admin';
  let separadorAtual = 'galerias';
  let servicos = [];       // lista em memória (para pesquisa e relatórios)
  let despesas = [];
  let editandoId = null;   // serviço em edição

  /* ------------------------------ utilitários ------------------------------ */

  function dinheiro(v) {
    return Math.round(Number(v) || 0).toLocaleString('pt-PT') + ' ' + MOEDA;
  }

  function hoje() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function dataCurta(iso) {
    if (!iso) return '';
    const p = iso.slice(0, 10).split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  function opcoes(select, lista) {
    select.replaceChildren();
    lista.forEach(function (t) { select.appendChild(U.criar('option', { value: t, texto: t })); });
  }

  function botao(texto, classe, aoClicar) {
    const b = U.criar('button', { type: 'button', class: classe, texto: texto });
    b.addEventListener('click', aoClicar);
    return b;
  }

  function mensagemErro(e) {
    if (e && e.tipo === 'acesso') return 'Não tem permissão para esta acção.';
    if (e && e.tipo === 'ultimo_admin') return 'Tem de existir pelo menos um administrador activo.';
    if (e && e.tipo === 'espaco') return e.message;
    return 'Não foi possível concluir. Tente outra vez.';
  }

  function vazio(texto) { return U.criar('p', { class: 'ad-vazio', texto: texto }); }


  /* ======================================================================
     SEPARADORES
     ====================================================================== */

  function montarSeparadores() {
    const permitidos = SEPARADORES[nivel] || ['galerias'];
    const tabs = el('pn-separadores');
    tabs.hidden = permitidos.length < 2;   // assistente: só Galerias, não precisa de menu
    tabs.querySelectorAll('.pn-separador').forEach(function (b) {
      b.hidden = permitidos.indexOf(b.dataset.tab) < 0;
    });
    document.querySelectorAll('[data-so-admin]').forEach(function (n) { n.hidden = nivel !== 'admin'; });
    irPara('galerias');
  }

  function irPara(nome) {
    separadorAtual = nome;
    document.querySelectorAll('#pn-separadores .pn-separador').forEach(function (b) {
      b.setAttribute('aria-selected', b.dataset.tab === nome ? 'true' : 'false');
    });
    document.querySelectorAll('[data-sec]').forEach(function (s) { s.hidden = s.dataset.sec !== nome; });
    if (nome === 'servicos') carregarServicos();
    if (nome === 'despesas') carregarDespesas();
    if (nome === 'relatorios') carregarRelatorios();
    if (nome === 'equipa') carregarEquipa();
  }

  el('pn-separadores').addEventListener('click', function (e) {
    const b = e.target.closest('.pn-separador');
    if (b && !b.hidden) irPara(b.dataset.tab);
  });

  function iniciar(perfil) {
    nivel = perfil.nivel;
    editandoId = null;
    el('sv-data').value = hoje();
    el('dp-data').value = hoje();
    montarSeparadores();
    definirModo('kz');
    preencherPacotes(el('sv-tipo').value);
  }

  document.addEventListener('admin:perfil', function (e) { iniciar(e.detail); });
  // Se o admin.js já tinha avisado antes deste ficheiro carregar (sessão já iniciada), usa o perfil guardado
  if (Estudio.perfilActual) iniciar(Estudio.perfilActual);

  opcoes(el('dp-categoria'), CATEGORIAS);


  /* ======================================================================
     SERVIÇOS FEITOS (+ pagamentos, só administrador)
     --------------------------------------------------------------------
     Os pacotes e os preços vêm AUTOMATICAMENTE da Loja (js/dados.js).
     Escolhe-se o tipo → o pacote → o preço aparece → indica-se o desconto.
     ====================================================================== */

  const PRODUTOS = (Estudio.dados && Estudio.dados.produtos) || [];
  const OUTRO = '__outro';

  // Tipos de serviço = categorias da Loja (na mesma ordem) + os extras do config.js
  const TIPOS_SERVICO = (function () {
    const lista = [];
    PRODUTOS.forEach(function (p) { if (lista.indexOf(p.categoria) < 0) lista.push(p.categoria); });
    (cfg.tiposExtra || ['Corporativo', 'Vídeo', 'Outro']).forEach(function (t) { if (lista.indexOf(t) < 0) lista.push(t); });
    return lista;
  })();

  let modoDesconto = 'kz';   // 'kz' (kwanzas) ou 'pc' (percentagem)

  opcoes(el('sv-tipo'), TIPOS_SERVICO);

  function pacotesDoTipo(tipo) {
    return PRODUTOS.filter(function (p) { return p.categoria === tipo; });
  }

  /* Enche a lista de pacotes conforme o tipo escolhido */
  function preencherPacotes(tipo, pacoteSelecionado) {
    const select = el('sv-pacote');
    const pacotes = pacotesDoTipo(tipo);
    select.replaceChildren();
    if (pacotes.length) {
      select.appendChild(U.criar('option', { value: '', texto: 'Escolha o pacote…' }));
      pacotes.forEach(function (p) {
        select.appendChild(U.criar('option', { value: p.id, texto: p.nome + (nivel === 'admin' ? '  ·  ' + dinheiro(p.preco) : '') }));
      });
    }
    select.appendChild(U.criar('option', { value: OUTRO, texto: pacotes.length ? 'Outro / preço combinado' : 'Preço combinado com o cliente' }));
    select.value = pacoteSelecionado !== undefined ? pacoteSelecionado : (pacotes.length ? '' : OUTRO);
    el('sv-ajuda-pacote').textContent = pacotes.length
      ? 'Os pacotes e os preços vêm da Loja do site. Se mudar o preço na Loja, aqui muda também.'
      : 'Este tipo de serviço não tem pacotes na Loja. Combine o preço com o cliente e escreva-o abaixo.';
    aoMudarPacote(false);
  }

  /* Mostra/esconde a descrição livre e preenche o preço do pacote */
  function aoMudarPacote(preencherPreco) {
    const v = el('sv-pacote').value;
    el('sv-outro-caixa').hidden = v !== OUTRO;
    if (preencherPreco !== false && nivel === 'admin') {
      const p = PRODUTOS.filter(function (x) { return x.id === v; })[0];
      if (p) { el('sv-preco').value = p.preco; el('sv-desconto').value = ''; }
      else if (v === OUTRO || v === '') el('sv-preco').value = '';
    }
    atualizarResumo();
  }

  /* Calcula o desconto em kwanzas (aceita kz ou %) e o total a pagar */
  function calcularValores() {
    const preco = Math.max(0, Number(el('sv-preco').value) || 0);
    let desc = Math.max(0, Number(el('sv-desconto').value) || 0);
    if (modoDesconto === 'pc') desc = Math.round(preco * Math.min(desc, 100) / 100);
    desc = Math.min(Math.round(desc), preco);
    return { preco: preco, desconto: desc, total: preco - desc };
  }

  function atualizarResumo() {
    const v = calcularValores();
    el('sv-r-preco').textContent = dinheiro(v.preco);
    el('sv-r-desc').textContent = '− ' + dinheiro(v.desconto);
    el('sv-r-total').textContent = dinheiro(v.total);
  }

  el('sv-tipo').addEventListener('change', function () { preencherPacotes(el('sv-tipo').value); });
  el('sv-pacote').addEventListener('change', function () { aoMudarPacote(true); });
  el('sv-preco').addEventListener('input', atualizarResumo);
  el('sv-desconto').addEventListener('input', atualizarResumo);
  document.querySelectorAll('.sv-modo__b').forEach(function (b) {
    b.addEventListener('click', function () {
      definirModo(b.dataset.modo);
      atualizarResumo();
    });
  });

  function definirModo(modo) {
    modoDesconto = modo;
    document.querySelectorAll('.sv-modo__b').forEach(function (x) {
      x.setAttribute('aria-pressed', x.dataset.modo === modo ? 'true' : 'false');
    });
    el('sv-desconto').placeholder = modo === 'pc' ? '0 %' : '0 Kz';
  }

  function carregarServicos() {
    return nuvem.servicos().then(function (lista) {
      servicos = lista;
      desenharServicos();
    }).catch(function () {
      el('sv-lista').replaceChildren(U.criar('p', { class: 'campo__erro', texto: 'Não foi possível carregar os serviços.' }));
    });
  }

  el('sv-pesquisa').addEventListener('input', desenharServicos);

  function desenharServicos() {
    const q = el('sv-pesquisa').value.trim().toLowerCase();
    const lista = el('sv-lista');
    lista.replaceChildren();
    const vistos = servicos.filter(function (s) {
      return !q || (s.cliente + ' ' + s.tipo + ' ' + s.pacote).toLowerCase().indexOf(q) >= 0;
    });
    if (!vistos.length) {
      lista.appendChild(vazio(servicos.length ? 'Nenhum serviço encontrado.' : 'Ainda não há serviços registados. Preencha o formulário acima para registar o primeiro.'));
      return;
    }
    vistos.forEach(function (s) { lista.appendChild(cartaoServico(s)); });
  }

  /* Uma linha "etiqueta ........ valor" do cartão */
  function linhaValor(rotulo, valor, classe) {
    return U.criar('div', { class: 'sv-linha' + (classe ? ' ' + classe : '') }, [
      U.criar('dt', { texto: rotulo }), U.criar('dd', { texto: valor })
    ]);
  }

  function cartaoServico(s) {
    const admin = nivel === 'admin';
    const falta = admin ? Math.max(0, s.valor - s.pago) : 0;
    let estado = null;
    if (admin) {
      if (s.valor > 0 && falta === 0) estado = ['Pago', 'sv-estado--pago'];
      else if (s.pago > 0) estado = ['Pago em parte', 'sv-estado--parcial'];
      else estado = ['Por pagar', 'sv-estado--aberto'];
    }

    const botoes = [botao('Editar', 'btn btn--contorno', function () { editarServico(s); })];
    if (admin) botoes.push(botao('Apagar', 'btn btn--contorno ad-perigo', function () {
      if (window.confirm('Apagar o serviço de ' + s.cliente + ' e os seus pagamentos? Não dá para desfazer.')) {
        nuvem.apagarServico(s.id).then(carregarServicos).catch(function (e) { U.mostrarAviso(mensagemErro(e)); });
      }
    }));

    const filhos = [
      U.criar('div', { class: 'ad-cartao__topo' }, [
        U.criar('div', {}, [
          U.criar('h3', { texto: s.cliente }),
          U.criar('p', { class: 'ad-cartao__sub', texto: s.tipo + (s.pacote ? ' · ' + s.pacote : '') }),
          U.criar('p', { class: 'ad-cartao__sub', texto: 'Serviço em ' + dataCurta(s.data) })
        ]),
        estado ? U.criar('span', { class: 'sv-estado ' + estado[1], texto: estado[0] }) : document.createTextNode('')
      ])
    ];
    if (s.notas) filhos.push(U.criar('p', { class: 'ad-cartao__sub', texto: 'Nota: ' + s.notas }));

    if (admin) {
      const dl = U.criar('dl', { class: 'sv-contas' });
      dl.appendChild(linhaValor('Preço do pacote', dinheiro(s.preco)));
      if (s.desconto > 0) {
        const pc = s.preco ? Math.round(s.desconto / s.preco * 1000) / 10 : 0;
        dl.appendChild(linhaValor('Desconto (' + String(pc).replace('.', ',') + ' %)', '− ' + dinheiro(s.desconto), 'sv-linha--desc'));
      }
      dl.appendChild(linhaValor('Total a pagar', dinheiro(s.valor), 'sv-linha--total'));
      dl.appendChild(linhaValor('Já recebido', dinheiro(s.pago)));
      dl.appendChild(linhaValor(falta > 0 ? 'Falta receber' : 'Em dívida', falta > 0 ? dinheiro(falta) : '—', falta > 0 ? 'sv-linha--falta' : ''));
      filhos.push(dl);

      const pct = s.valor > 0 ? Math.min(100, Math.round(s.pago / s.valor * 100)) : 0;
      const fio = U.criar('span', { class: 'sv-prog__fio' });
      fio.style.width = pct + '%';
      filhos.push(U.criar('div', { class: 'sv-prog', 'aria-label': pct + ' % pago' }, [U.criar('span', { class: 'sv-prog__pista' }, [fio]), U.criar('small', { texto: pct + ' % pago' })]));
      filhos.push(blocoPagamentos(s));
    }
    filhos.push(U.criar('div', { class: 'ad-cartao__botoes' }, botoes));
    return U.criar('article', { class: 'ad-cartao sv-cartao' }, filhos);
  }

  /* Pagamentos de um serviço: lista + mini-formulário "adicionar" */
  function blocoPagamentos(s) {
    const caixa = U.criar('div', { class: 'pn-pagamentos' });
    caixa.appendChild(U.criar('h4', { texto: 'Pagamentos recebidos' }));
    if (s.pagamentos.length) {
      const ul = U.criar('ul', { class: 'pn-pag-lista' });
      s.pagamentos.forEach(function (p) {
        const apagar = botao('×', 'pn-pag-x', function () {
          if (window.confirm('Apagar este pagamento de ' + dinheiro(p.valor) + '?')) {
            nuvem.apagarPagamento(p.id).then(carregarServicos).catch(function (e) { U.mostrarAviso(mensagemErro(e)); });
          }
        });
        apagar.setAttribute('aria-label', 'Apagar pagamento');
        ul.appendChild(U.criar('li', {}, [
          U.criar('span', { texto: dataCurta(p.data) + (p.metodo ? ' · ' + p.metodo : '') }),
          U.criar('strong', { texto: dinheiro(p.valor) }),
          apagar
        ]));
      });
      caixa.appendChild(ul);
    } else {
      caixa.appendChild(U.criar('p', { class: 'ad-cartao__sub', texto: 'Ainda não há pagamentos. Registe o sinal ou o pagamento total abaixo.' }));
    }

    const valor = U.criar('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'Valor (Kz)', 'aria-label': 'Valor do pagamento' });
    const falta = Math.max(0, s.valor - s.pago);
    if (falta > 0) valor.value = falta;   // sugere o que falta, para pagar o resto com um toque
    const data = U.criar('input', { type: 'date', 'aria-label': 'Data do pagamento' });
    data.value = hoje();
    const metodo = U.criar('select', { 'aria-label': 'Método de pagamento' },
      ['Transferência', 'Dinheiro', 'Multicaixa', 'Outro'].map(function (m) { return U.criar('option', { value: m, texto: m }); }));
    const ok = botao('+ Registar pagamento', 'btn btn--contorno', function () {
      const v = Number(valor.value);
      if (!(v > 0) || !data.value) { U.mostrarAviso('Escreva o valor e a data do pagamento.'); return; }
      ok.disabled = true;
      nuvem.adicionarPagamento(s.id, { valor: v, data: data.value, metodo: metodo.value })
        .then(carregarServicos)
        .catch(function (e) { U.mostrarAviso(mensagemErro(e)); ok.disabled = false; });
    });
    caixa.appendChild(U.criar('div', { class: 'pn-pag-novo' }, [valor, data, metodo, ok]));
    return caixa;
  }

  function editarServico(s) {
    editandoId = s.id;
    el('sv-cliente').value = s.cliente;
    el('sv-data').value = s.data;
    el('sv-notas').value = s.notas || '';
    const tipo = TIPOS_SERVICO.indexOf(s.tipo) >= 0 ? s.tipo : 'Outro';
    el('sv-tipo').value = tipo;
    // Procura o pacote pelo nome; se não existir na Loja, fica como "Outro" com a descrição escrita
    const p = pacotesDoTipo(tipo).filter(function (x) { return x.nome === s.pacote; })[0];
    preencherPacotes(tipo, p ? p.id : OUTRO);
    el('sv-outro').value = p ? '' : (s.pacote || '');
    if (nivel === 'admin') {
      definirModo('kz');
      el('sv-preco').value = s.preco || '';
      el('sv-desconto').value = s.desconto || '';
      atualizarResumo();
    }
    el('sv-form-titulo').textContent = 'Editar serviço de ' + s.cliente;
    el('sv-guardar').textContent = 'Guardar alterações';
    el('sv-cancelar').hidden = false;
    el('sv-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function limparFormServico() {
    editandoId = null;
    el('sv-form').reset();
    el('sv-data').value = hoje();
    definirModo('kz');
    preencherPacotes(el('sv-tipo').value);
    el('sv-form-titulo').textContent = 'Registar um serviço';
    el('sv-guardar').textContent = 'Guardar serviço';
    el('sv-cancelar').hidden = true;
    el('sv-erro').textContent = '';
  }

  el('sv-cancelar').addEventListener('click', limparFormServico);

  el('sv-form').addEventListener('submit', function (evento) {
    evento.preventDefault();
    const erro = el('sv-erro');
    erro.textContent = '';
    const escolha = el('sv-pacote').value;
    const produto = PRODUTOS.filter(function (x) { return x.id === escolha; })[0];
    const dados = {
      cliente: el('sv-cliente').value.trim(), tipo: el('sv-tipo').value,
      data: el('sv-data').value, notas: el('sv-notas').value.trim(),
      pacote: produto ? produto.nome : el('sv-outro').value.trim()
    };
    if (!dados.cliente) { erro.textContent = 'Escreva o nome do cliente.'; el('sv-cliente').focus(); return; }
    if (!dados.data) { erro.textContent = 'Escolha a data do serviço.'; return; }
    if (!escolha) { erro.textContent = 'Escolha o pacote contratado (ou "Outro / preço combinado").'; el('sv-pacote').focus(); return; }
    if (nivel === 'admin') {
      const v = calcularValores();
      if (!(v.preco > 0)) { erro.textContent = 'Indique o preço do serviço.'; el('sv-preco').focus(); return; }
      if (modoDesconto === 'pc' && Number(el('sv-desconto').value) > 100) { erro.textContent = 'O desconto em percentagem não pode passar de 100 %.'; return; }
      dados.preco = v.preco;
      dados.desconto = v.desconto;
    }
    const b = el('sv-guardar');
    b.disabled = true;
    const acao = editandoId ? nuvem.editarServico(editandoId, dados) : nuvem.criarServico(dados);
    acao.then(function () {
      limparFormServico();
      U.mostrarAviso('Serviço guardado.');
      return carregarServicos();
    }).catch(function (e) { erro.textContent = mensagemErro(e); })
      .then(function () { b.disabled = false; });
  });


  /* ======================================================================
     DESPESAS (só administrador)
     ====================================================================== */

  function carregarDespesas() {
    return nuvem.despesas().then(function (lista) {
      despesas = lista;
      desenharDespesas();
    }).catch(function () {
      el('dp-lista').replaceChildren(U.criar('p', { class: 'campo__erro', texto: 'Não foi possível carregar as despesas.' }));
    });
  }

  function desenharDespesas() {
    const lista = el('dp-lista');
    lista.replaceChildren();
    const mes = hoje().slice(0, 7);
    const totalMes = despesas.filter(function (d) { return d.data.slice(0, 7) === mes; })
      .reduce(function (t, d) { return t + d.valor; }, 0);
    el('dp-resumo').textContent = 'Gasto este mês: ' + dinheiro(totalMes) + ' · Total registado: ' +
      dinheiro(despesas.reduce(function (t, d) { return t + d.valor; }, 0));
    if (!despesas.length) { lista.appendChild(vazio('Ainda não há despesas registadas.')); return; }
    despesas.forEach(function (d) {
      lista.appendChild(U.criar('article', { class: 'ad-cartao ad-cartao--linha' }, [
        U.criar('div', {}, [
          U.criar('h3', { texto: d.descricao }),
          U.criar('p', { class: 'ad-cartao__sub', texto: d.categoria + ' · ' + dataCurta(d.data) })
        ]),
        U.criar('strong', { class: 'pn-valor', texto: dinheiro(d.valor) }),
        botao('Apagar', 'btn btn--contorno ad-perigo', function () {
          if (window.confirm('Apagar a despesa "' + d.descricao + '"?')) {
            nuvem.apagarDespesa(d.id).then(carregarDespesas).catch(function (e) { U.mostrarAviso(mensagemErro(e)); });
          }
        })
      ]));
    });
  }

  el('dp-form').addEventListener('submit', function (evento) {
    evento.preventDefault();
    const erro = el('dp-erro');
    erro.textContent = '';
    const dados = {
      descricao: el('dp-descricao').value.trim(), categoria: el('dp-categoria').value,
      valor: Number(el('dp-valor').value), data: el('dp-data').value
    };
    if (!dados.descricao) { erro.textContent = 'Escreva a descrição da despesa.'; return; }
    if (!(dados.valor > 0)) { erro.textContent = 'O valor tem de ser maior que zero.'; return; }
    if (!dados.data) { erro.textContent = 'Escolha a data.'; return; }
    const b = evento.target.querySelector('button[type="submit"]');
    b.disabled = true;
    nuvem.criarDespesa(dados).then(function () {
      el('dp-descricao').value = '';
      el('dp-valor').value = '';
      return carregarDespesas();
    }).catch(function (e) { erro.textContent = mensagemErro(e); })
      .then(function () { b.disabled = false; });
  });


  /* ======================================================================
     RELATÓRIOS
     ====================================================================== */

  function carregarRelatorios() {
    const pedidos = [nuvem.servicos()];
    if (nivel === 'admin') pedidos.push(nuvem.despesas());
    Promise.all(pedidos).then(function (r) {
      servicos = r[0];
      despesas = r[1] || [];
      const anos = {};
      anos[new Date().getFullYear()] = true;
      servicos.forEach(function (s) { anos[s.data.slice(0, 4)] = true; });
      despesas.forEach(function (d) { anos[d.data.slice(0, 4)] = true; });
      servicos.forEach(function (s) { s.pagamentos.forEach(function (p) { anos[p.data.slice(0, 4)] = true; }); });
      const select = el('rl-ano');
      const anterior = select.value;
      select.replaceChildren();
      Object.keys(anos).sort().reverse().forEach(function (a) { select.appendChild(U.criar('option', { value: a, texto: a })); });
      if (anterior && anos[anterior]) select.value = anterior;
      desenharRelatorios();
    }).catch(function () {
      el('rl-conteudo').replaceChildren(U.criar('p', { class: 'campo__erro', texto: 'Não foi possível carregar os relatórios.' }));
    });
  }

  el('rl-ano').addEventListener('change', desenharRelatorios);

  function somaPorMes(lista, ano, valorDe, dataDe) {
    const meses = new Array(12).fill(0);
    lista.forEach(function (x) {
      const d = dataDe(x);
      if (d.slice(0, 4) === ano) meses[Number(d.slice(5, 7)) - 1] += valorDe(x);
    });
    return meses;
  }

  /* Cartão com um número grande (indicador) */
  function indicador(titulo, valor, classe, explicacao) {
    return U.criar('div', { class: 'rl-ind' + (classe ? ' ' + classe : '') }, [
      U.criar('span', { texto: titulo }), U.criar('strong', { texto: valor }),
      U.criar('small', { texto: explicacao || '' })
    ]);
  }

  /* Barras horizontais simples: cada item { nome, valor, texto } */
  function barras(itens, vazioTexto) {
    const caixa = U.criar('div', { class: 'rl-barras' });
    const max = Math.max.apply(null, itens.map(function (i) { return i.valor; }).concat([0]));
    if (!itens.length || max === 0) { caixa.appendChild(vazio(vazioTexto)); return caixa; }
    itens.forEach(function (i) {
      const fio = U.criar('span', { class: 'rl-fio' });
      fio.style.width = Math.max(2, (i.valor / max) * 100) + '%';
      caixa.appendChild(U.criar('div', { class: 'rl-linha' }, [
        U.criar('span', { class: 'rl-nome', texto: i.nome }),
        U.criar('span', { class: 'rl-pista' }, [fio]),
        U.criar('span', { class: 'rl-num', texto: i.texto })
      ]));
    });
    return caixa;
  }

  /* Duas barras por mês: recebido (dourado) e despesas (vermelho) */
  function barrasDuplas(nomes, a, b) {
    const max = Math.max.apply(null, a.concat(b).concat([0]));
    const caixa = U.criar('div', { class: 'rl-barras' }, [
      U.criar('p', { class: 'rl-legenda' }, [
        U.criar('span', {}, [U.criar('i'), 'Recebido']), U.criar('span', {}, [U.criar('i', { class: 'mau' }), 'Despesas'])
      ])
    ]);
    if (max === 0) { caixa.appendChild(vazio('Sem movimentos neste ano.')); return caixa; }
    function pista(v, extra) {
      const fio = U.criar('span', { class: 'rl-fio' + extra });
      fio.style.width = (v ? Math.max(2, (v / max) * 100) : 0) + '%';
      return U.criar('span', { class: 'rl-pista' }, [fio]);
    }
    nomes.forEach(function (m, i) {
      caixa.appendChild(U.criar('div', { class: 'rl-linha' }, [
        U.criar('span', { class: 'rl-nome', texto: m }),
        U.criar('span', { class: 'rl-duplo' }, [pista(a[i], ''), pista(b[i], ' rl-fio--mau')]),
        U.criar('span', { class: 'rl-num', texto: dinheiro(a[i] - b[i]) })
      ]));
    });
    return caixa;
  }

  function secao(titulo, conteudo, nota) {
    const filhos = [U.criar('h2', { texto: titulo })];
    if (nota) filhos.push(U.criar('p', { class: 'ad-cartao__sub', texto: nota }));
    filhos.push(conteudo);
    return U.criar('section', { class: 'rl-secao' }, filhos);
  }

  function desenharRelatorios() {
    const ano = el('rl-ano').value || String(new Date().getFullYear());
    const admin = nivel === 'admin';
    el('rl-intro').textContent = admin
      ? 'Veja quanto o estúdio ganhou e gastou, em que meses trabalhou mais e que serviços os clientes mais pedem. Tudo é calculado a partir dos serviços, pagamentos e despesas que registou. Escolha o ano abaixo.'
      : 'Veja em que meses o estúdio trabalhou mais e que serviços os clientes mais pedem. Escolha o ano abaixo.';
    const raiz = el('rl-conteudo');
    raiz.replaceChildren();

    const doAno = servicos.filter(function (s) { return s.data.slice(0, 4) === ano; });
    const porMes = new Array(12).fill(0);
    doAno.forEach(function (s) { porMes[Number(s.data.slice(5, 7)) - 1]++; });

    /* --- Dinheiro (só administrador) --- */
    if (admin) {
      const todosPag = [];
      servicos.forEach(function (s) { s.pagamentos.forEach(function (p) { todosPag.push(p); }); });
      const recMes = somaPorMes(todosPag, ano, function (p) { return p.valor; }, function (p) { return p.data; });
      const despMes = somaPorMes(despesas, ano, function (d) { return d.valor; }, function (d) { return d.data; });
      const soma = function (a) { return a.reduce(function (t, n) { return t + n; }, 0); };
      const recebido = soma(recMes), gasto = soma(despMes), lucro = recebido - gasto;
      const porReceber = servicos.reduce(function (t, s) { return t + Math.max(0, s.valor - s.pago); }, 0);

      const vendido = doAno.reduce(function (t, x) { return t + x.valor; }, 0);
      const descontos = doAno.reduce(function (t, x) { return t + (x.desconto || 0); }, 0);

      raiz.appendChild(U.criar('div', { class: 'rl-indicadores' }, [
        indicador('Recebido em ' + ano, dinheiro(recebido), 'rl-ind--bom', 'Soma de todos os pagamentos recebidos neste ano.'),
        indicador('Despesas em ' + ano, dinheiro(gasto), 'rl-ind--mau', 'Tudo o que o estúdio gastou neste ano.'),
        indicador(lucro >= 0 ? 'Lucro em ' + ano : 'Prejuízo em ' + ano, dinheiro(Math.abs(lucro)), lucro >= 0 ? 'rl-ind--bom' : 'rl-ind--mau',
          lucro >= 0 ? 'Recebido menos despesas: o que sobrou.' : 'Gastou mais do que recebeu neste ano.'),
        indicador('Ainda por receber', dinheiro(porReceber), 'rl-ind--aviso', 'O que os clientes ainda devem (todos os anos).'),
        indicador('Vendido em ' + ano, dinheiro(vendido), '', 'Total dos serviços feitos no ano, já com descontos.'),
        indicador('Descontos dados', dinheiro(descontos), '', 'Quanto deixou de cobrar em descontos neste ano.')
      ]));

      /* Tabela mês a mês: recebido, despesas, lucro */
      const tabela = U.criar('table', { class: 'rl-tabela' });
      tabela.appendChild(U.criar('thead', {}, [U.criar('tr', {}, ['Mês', 'Recebido', 'Despesas', 'Lucro'].map(function (t) {
        return U.criar('th', { texto: t });
      }))]));
      const corpo = U.criar('tbody');
      MESES.forEach(function (m, i) {
        const l = recMes[i] - despMes[i];
        corpo.appendChild(U.criar('tr', {}, [
          U.criar('td', { texto: m }),
          U.criar('td', { texto: dinheiro(recMes[i]) }),
          U.criar('td', { texto: dinheiro(despMes[i]) }),
          U.criar('td', { class: l < 0 ? 'rl-neg' : 'rl-pos', texto: (l < 0 ? '−' : '') + dinheiro(Math.abs(l)) })
        ]));
      });
      tabela.appendChild(corpo);
      raiz.appendChild(secao('Ganhos e perdas por mês',
        U.criar('div', {}, [
          barrasDuplas(MESES, recMes, despMes),
          U.criar('div', { class: 'rl-tabela-caixa' }, [tabela])
        ]), 'O dinheiro conta no mês em que o pagamento foi recebido. O número à direita é o lucro do mês.'));
    }

    /* --- Meses com mais serviços (todos os níveis com relatórios) --- */
    raiz.appendChild(secao('Meses com mais serviços',
      barras(MESES.map(function (m, i) { return { nome: m, valor: porMes[i], texto: String(porMes[i]) }; }), 'Sem serviços neste ano.'),
      doAno.length + ' serviços em ' + ano + '.'));

    /* --- Tipos de serviço mais pedidos --- */
    const tipos = {};
    doAno.forEach(function (s) {
      const t = tipos[s.tipo] || (tipos[s.tipo] = { n: 0, valor: 0 });
      t.n++; t.valor += s.valor || 0;
    });
    const listaTipos = Object.keys(tipos).map(function (k) { return { nome: k, n: tipos[k].n, valor: tipos[k].valor }; })
      .sort(function (a, b) { return b.n - a.n || b.valor - a.valor; });
    raiz.appendChild(secao('Serviços mais pedidos',
      barras(listaTipos.map(function (t) {
        return { nome: t.nome, valor: t.n, texto: t.n + (admin ? ' · ' + dinheiro(t.valor) : '') };
      }), 'Sem serviços neste ano.')));

    /* --- Quem ainda deve (administrador) --- */
    if (admin) {
      const devedores = servicos.filter(function (s) { return s.valor - s.pago > 0; })
        .sort(function (a, b) { return (b.valor - b.pago) - (a.valor - a.pago); });
      const lista = U.criar('div', { class: 'rl-barras' });
      if (!devedores.length) lista.appendChild(vazio('Está tudo pago. 🎉'));
      devedores.forEach(function (s) {
        lista.appendChild(U.criar('div', { class: 'rl-divida' }, [
          U.criar('span', { texto: s.cliente + ' · ' + s.tipo + ' · ' + dataCurta(s.data) }),
          U.criar('strong', { texto: 'Falta ' + dinheiro(s.valor - s.pago) })
        ]));
      });
      raiz.appendChild(secao('Quanto falta receber', lista, 'Serviços de todos os anos com pagamento em aberto.'));
    }
  }


  /* ======================================================================
     EQUIPA (só administrador)
     ====================================================================== */

  function carregarEquipa() {
    const lista = el('eq-lista');
    nuvem.equipa().then(function (membros) {
      lista.replaceChildren();
      const pendentes = membros.filter(function (m) { return !m.nivel; });
      const activos = membros.filter(function (m) { return m.nivel; });
      if (pendentes.length) {
        lista.appendChild(U.criar('h2', { class: 'eq-titulo', texto: 'Contas por activar' }));
        pendentes.forEach(function (m) { lista.appendChild(cartaoMembro(m, true)); });
        lista.appendChild(U.criar('h2', { class: 'eq-titulo', texto: 'Equipa' }));
      }
      activos.forEach(function (m) { lista.appendChild(cartaoMembro(m, false)); });
    }).catch(function (e) {
      lista.replaceChildren(U.criar('p', { class: 'campo__erro', texto: mensagemErro(e) }));
    });
  }

  function cartaoMembro(m, novo) {
    const nome = U.criar('input', { type: 'text', placeholder: 'Nome', 'aria-label': 'Nome', value: m.nome || '' });
    const nivelSel = U.criar('select', { 'aria-label': 'Nível de acesso' }, [
      U.criar('option', { value: 'admin', texto: 'Administrador' }),
      U.criar('option', { value: 'gestor', texto: 'Gestor' }),
      U.criar('option', { value: 'assistente', texto: 'Assistente' })
    ]);
    nivelSel.value = m.nivel || 'assistente';
    const activo = U.criar('input', { type: 'checkbox', 'aria-label': 'Activo' });
    activo.checked = novo ? true : !!m.activo;

    const guardar = botao(novo ? 'Dar acesso' : 'Guardar', 'btn btn--primario', function () {
      if (!nome.value.trim()) { U.mostrarAviso('Escreva o nome da pessoa.'); return; }
      guardar.disabled = true;
      nuvem.definirPerfil(m.user_id, nome.value.trim(), nivelSel.value, activo.checked)
        .then(function () { U.mostrarAviso('Guardado.'); carregarEquipa(); })
        .catch(function (e) { U.mostrarAviso(mensagemErro(e)); guardar.disabled = false; });
    });

    return U.criar('article', { class: 'ad-cartao' }, [
      U.criar('p', { class: 'ad-cartao__sub', texto: m.email }),
      U.criar('div', { class: 'eq-campos' }, [
        nome, nivelSel,
        U.criar('label', { class: 'eq-activo' }, [activo, document.createTextNode(' Activo')]),
        guardar
      ])
    ]);
  }
})();
