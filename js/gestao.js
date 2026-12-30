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
      else estado = ['Sem pagamento', 'sv-estado--aberto'];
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
      dl.appendChild(linhaValor('Total do serviço', dinheiro(s.valor), 'sv-linha--total'));
      dl.appendChild(linhaValor('Já recebido', dinheiro(s.pago)));
      if (falta > 0) dl.appendChild(linhaValor('Falta receber', dinheiro(falta), 'sv-linha--falta'));
      else if (s.valor > 0) dl.appendChild(linhaValor('Situação', '✓ Totalmente pago', 'sv-linha--ok'));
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
      caixa.appendChild(U.criar('p', { class: 'ad-cartao__sub', texto: 'Ainda não há pagamentos. Registe abaixo o sinal ou o pagamento total que o cliente fez.' }));
    }

    const falta = Math.max(0, s.valor - s.pago);
    // Serviço já pago por inteiro: não há mais nada a receber, por isso não se mostra o formulário
    if (s.valor > 0 && falta === 0) {
      caixa.appendChild(U.criar('p', { class: 'pn-pago-tudo', texto: '✓ Pago por inteiro. Não há mais nada a receber deste cliente.' }));
      return caixa;
    }
    const valor = U.criar('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', placeholder: 'Valor (Kz)', 'aria-label': 'Valor do pagamento' });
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

  const soma = function (a) { return a.reduce(function (t, n) { return t + n; }, 0); };

  /* ----- números curtos para os eixos dos gráficos: 1,2 M · 350 mil ----- */
  function curto(v) {
    const n = Math.abs(v);
    const sinal = v < 0 ? '−' : '';
    if (n >= 1e6) return sinal + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',') + ' M';
    if (n >= 1e3) return sinal + Math.round(n / 1e3) + ' mil';
    return sinal + Math.round(n);
  }

  function percentagem(v, casas) {
    return (Math.round(v * Math.pow(10, casas || 0)) / Math.pow(10, casas || 0)).toString().replace('.', ',') + ' %';
  }

  /* Passo "redondo" (1, 2, 2,5, 5 × 10ⁿ) para as linhas de grelha do gráfico */
  function passoBonito(max, inteiro) {
    const bruto = Math.max(max, 1e-9) / 4;
    const e = Math.pow(10, Math.floor(Math.log10(bruto)));
    const f = bruto / e;
    let passo = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
    if (inteiro) passo = Math.max(1, Math.ceil(passo));
    return passo;
  }

  const NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, filhos) {
    const n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texto') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]);
    });
    (filhos || []).forEach(function (f) { n.appendChild(f); });
    return n;
  }

  /* ======================================================================
     GRÁFICO DE COLUNAS (SVG): 1 ou 2 séries por mês, aceita valores negativos
     series: [{ nome, valores[12], classe }]   formato: função que escreve o valor
     ====================================================================== */
  function graficoColunas(series, formato, opcoes) {
    opcoes = opcoes || {};
    const L = opcoes.largura || 480, A = opcoes.altura || 230;
    const m = { e: 50, d: 6, c: 10, b: 24 };
    const todos = [].concat.apply([], series.map(function (s) { return s.valores; }));
    const maximo = Math.max.apply(null, todos.concat([0]));
    const minimo = Math.min.apply(null, todos.concat([0]));
    const passo = passoBonito(maximo - minimo, opcoes.inteiro);
    const topo = Math.max(passo, Math.ceil(maximo / passo) * passo);
    const fundo = minimo < 0 ? Math.floor(minimo / passo) * passo : 0;
    const escala = (A - m.c - m.b) / (topo - fundo);
    const yDe = function (v) { return m.c + (topo - v) * escala; };
    const y0 = yDe(0);
    const larguraGrupo = (L - m.e - m.d) / 12;
    const larguraBarra = Math.min(opcoes.largura ? 34 : 20, (larguraGrupo - 8) / series.length);

    const filhos = [];
    // linhas de grelha e valores do eixo
    const passos = Math.round((topo - fundo) / passo);
    for (let i = 0; i <= passos; i++) {
      const v = fundo + passo * i;
      const y = yDe(v);
      filhos.push(svg('line', { x1: m.e, x2: L - m.d, y1: y, y2: y, class: 'rl-grelha' }));
      filhos.push(svg('text', { x: m.e - 6, y: y + 4, class: 'rl-eixo', 'text-anchor': 'end', texto: curto(v) }));
    }
    if (fundo < 0) filhos.push(svg('line', { x1: m.e, x2: L - m.d, y1: y0, y2: y0, class: 'rl-zero' }));

    MESES.forEach(function (nome, i) {
      const x0 = m.e + i * larguraGrupo + (larguraGrupo - larguraBarra * series.length) / 2;
      series.forEach(function (s, k) {
        const v = s.valores[i];
        const h = Math.abs(v) * escala;
        const y = v >= 0 ? y0 - h : y0;
        let classe = s.classe;
        if (s.sinal) classe = v < 0 ? 'rl-c-mau' : 'rl-c-bom';
        if (opcoes.destaque === i && series.length === 1) classe += ' rl-c-destaque';
        const barra = svg('rect', { x: x0 + k * larguraBarra, y: y, width: larguraBarra - 2, height: Math.max(v ? 1.5 : 0, h), rx: 3, class: classe });
        barra.appendChild(svg('title', { texto: nome + ' — ' + s.nome + ': ' + formato(v) }));
        filhos.push(barra);
      });
      filhos.push(svg('text', { x: m.e + i * larguraGrupo + larguraGrupo / 2, y: A - 7, class: 'rl-eixo', 'text-anchor': 'middle', texto: nome }));
    });

    const grafico = svg('svg', { viewBox: '0 0 ' + L + ' ' + A, class: 'rl-svg', role: 'img', 'aria-label': opcoes.rotulo || 'Gráfico por mês' }, filhos);
    return U.criar('div', { class: 'rl-svg-caixa' }, [grafico]);
  }

  /* Barras horizontais com a percentagem do total */
  function barrasHorizontais(itens, vazioTexto, formato) {
    const caixa = U.criar('div', { class: 'rl-barras' });
    const max = Math.max.apply(null, itens.map(function (i) { return i.valor; }).concat([0]));
    const total = soma(itens.map(function (i) { return i.valor; }));
    if (!itens.length || max === 0) { caixa.appendChild(vazio(vazioTexto)); return caixa; }
    itens.forEach(function (i) {
      const fio = U.criar('span', { class: 'rl-fio' });
      fio.style.width = Math.max(2, (i.valor / max) * 100) + '%';
      caixa.appendChild(U.criar('div', { class: 'rl-linha' }, [
        U.criar('span', { class: 'rl-nome', texto: i.nome, title: i.nome }),
        U.criar('span', { class: 'rl-pista' }, [fio]),
        U.criar('span', { class: 'rl-num', texto: (formato ? formato(i.valor) : String(i.valor)) + ' · ' + percentagem(i.valor / total * 100) })
      ]));
    });
    return caixa;
  }

  /* Cartão de relatório: título, explicação curta e conteúdo */
  function cartaoRelatorio(titulo, explicacao, conteudo, larga) {
    return U.criar('section', { class: 'rl-cartao' + (larga ? ' rl-cartao--larga' : '') }, [
      U.criar('h3', { texto: titulo }),
      U.criar('p', { class: 'rl-cartao__expl', texto: explicacao }),
      conteudo
    ]);
  }

  function legenda(itens) {
    return U.criar('p', { class: 'rl-legenda' }, itens.map(function (i) {
      return U.criar('span', {}, [U.criar('i', { class: i[1] }), i[0]]);
    }));
  }

  /* Indicador: nome, valor grande, variação face ao ano anterior e explicação */
  function indicador(titulo, valor, classe, explicacao, variacao) {
    const filhos = [U.criar('span', { class: 'rl-ind__nome', texto: titulo }), U.criar('strong', { texto: valor })];
    if (variacao) filhos.push(variacao);
    filhos.push(U.criar('small', { texto: explicacao || '' }));
    return U.criar('div', { class: 'rl-ind' + (classe ? ' ' + classe : '') }, filhos);
  }

  /* Seta ▲ / ▼ com a variação em % face ao ano anterior (inverso: subir é mau, ex.: despesas) */
  function variacao(atual, anterior, anoAnterior, inverso) {
    if (!anterior) return U.criar('span', { class: 'rl-var' });   // sem ano anterior para comparar: não mostra nada
    const pc = (atual - anterior) / Math.abs(anterior) * 100;
    if (Math.abs(pc) < 0.5) return U.criar('span', { class: 'rl-var rl-var--neutra', texto: '= igual a ' + anoAnterior });
    const subiu = pc > 0;
    const bom = inverso ? !subiu : subiu;
    return U.criar('span', { class: 'rl-var ' + (bom ? 'rl-var--bom' : 'rl-var--mau'),
      texto: (subiu ? '▲ ' : '▼ ') + percentagem(Math.abs(pc)) + ' vs ' + anoAnterior });
  }

  function titulo(texto, sub) {
    return U.criar('div', { class: 'rl-titulo' }, [U.criar('h2', { texto: texto }), sub ? U.criar('p', { texto: sub }) : document.createTextNode('')]);
  }

  /* Números de um ano: tudo o que os relatórios precisam */
  function metricasDoAno(ano) {
    const doAno = servicos.filter(function (s) { return s.data.slice(0, 4) === ano; });
    const pagamentos = [];
    servicos.forEach(function (s) { s.pagamentos.forEach(function (p) { pagamentos.push(p); }); });
    const recMes = somaPorMes(pagamentos, ano, function (p) { return p.valor; }, function (p) { return p.data; });
    const despMes = somaPorMes(despesas, ano, function (d) { return d.valor; }, function (d) { return d.data; });
    const porMes = new Array(12).fill(0);
    doAno.forEach(function (s) { porMes[Number(s.data.slice(5, 7)) - 1]++; });
    const vendido = soma(doAno.map(function (s) { return s.valor || 0; }));
    const precoTabela = soma(doAno.map(function (s) { return s.preco || 0; }));
    return {
      doAno: doAno, n: doAno.length, porMes: porMes, recMes: recMes, despMes: despMes,
      recebido: soma(recMes), gasto: soma(despMes), lucro: soma(recMes) - soma(despMes),
      vendido: vendido, precoTabela: precoTabela, descontos: soma(doAno.map(function (s) { return s.desconto || 0; })),
      cobradoDoAno: soma(doAno.map(function (s) { return s.pago || 0; })),
      ticket: doAno.length ? vendido / doAno.length : 0
    };
  }

  /* Agrupa os serviços do ano por tipo ou por pacote */
  function agrupar(doAno, chave) {
    const mapa = {};
    doAno.forEach(function (s) {
      const k = chave(s);
      if (!k) return;
      const g = mapa[k] || (mapa[k] = { nome: k, n: 0, valor: 0 });
      g.n++; g.valor += s.valor || 0;
    });
    return Object.keys(mapa).map(function (k) { return mapa[k]; });
  }

  function desenharRelatorios() {
    const ano = el('rl-ano').value || String(new Date().getFullYear());
    const anoAnt = String(Number(ano) - 1);
    const admin = nivel === 'admin';
    el('rl-intro').textContent = admin
      ? 'Veja quanto o estúdio ganhou e gastou, que serviços dão mais resultado e onde pode crescer. Tudo é calculado a partir dos serviços, pagamentos e despesas que registou. Escolha o ano abaixo.'
      : 'Veja em que meses o estúdio trabalhou mais e que serviços os clientes mais pedem. Escolha o ano abaixo.';
    const raiz = el('rl-conteudo');
    raiz.replaceChildren();

    const a = metricasDoAno(ano), b = metricasDoAno(anoAnt);
    const melhorMesN = a.porMes.indexOf(Math.max.apply(null, a.porMes));
    const tipos = agrupar(a.doAno, function (s) { return s.tipo; }).sort(function (x, y) { return y.n - x.n || y.valor - x.valor; });
    const pacotes = agrupar(a.doAno, function (s) { return s.pacote; }).sort(function (x, y) { return y.n - x.n || y.valor - x.valor; }).slice(0, 6);

    // Clientes que voltaram (todos os anos): mais de um serviço com o mesmo nome
    const porCliente = {};
    servicos.forEach(function (s) { const k = s.cliente.trim().toLowerCase(); porCliente[k] = (porCliente[k] || 0) + 1; });
    const nClientes = Object.keys(porCliente).length;
    const nVoltaram = Object.keys(porCliente).filter(function (k) { return porCliente[k] > 1; }).length;

    if (!a.n && !(admin && (a.recebido || a.gasto))) {
      raiz.appendChild(vazio('Ainda não há serviços registados em ' + ano + '. Registe serviços no separador Serviços e os relatórios aparecem aqui.'));
      return;
    }

    /* ---------- 1. RESUMO ---------- */
    if (admin) {
      const margem = a.recebido > 0 ? a.lucro / a.recebido * 100 : 0;
      const porReceber = servicos.reduce(function (t, s) { return t + Math.max(0, s.valor - s.pago); }, 0);
      raiz.appendChild(titulo('Resumo de ' + ano, 'O essencial: quanto entrou, quanto saiu e o que sobrou.'));
      raiz.appendChild(U.criar('div', { class: 'rl-indicadores rl-indicadores--principais' }, [
        indicador('Recebido', dinheiro(a.recebido), 'rl-ind--bom', 'Pagamentos de clientes recebidos em ' + ano + '.', variacao(a.recebido, b.recebido, anoAnt)),
        indicador('Despesas', dinheiro(a.gasto), 'rl-ind--mau', 'Tudo o que o estúdio gastou em ' + ano + '.', variacao(a.gasto, b.gasto, anoAnt, true)),
        indicador(a.lucro >= 0 ? 'Lucro' : 'Prejuízo', dinheiro(Math.abs(a.lucro)), a.lucro >= 0 ? 'rl-ind--bom' : 'rl-ind--mau',
          'Recebido menos despesas.', variacao(a.lucro, b.lucro, anoAnt)),
        indicador('Margem de lucro', percentagem(margem, 1), margem >= 0 ? 'rl-ind--bom' : 'rl-ind--mau',
          'De cada 1 000 Kz recebidos, ficam ' + Math.round(margem * 10) + ' Kz de lucro.')
      ]));

      /* ---------- 2. CRESCIMENTO ---------- */
      const taxaCobranca = a.vendido > 0 ? a.cobradoDoAno / a.vendido * 100 : 0;
      const descPc = a.precoTabela > 0 ? a.descontos / a.precoTabela * 100 : 0;
      raiz.appendChild(titulo('Indicadores de crescimento', 'Números que mostram onde o estúdio pode melhorar.'));
      raiz.appendChild(U.criar('div', { class: 'rl-indicadores' }, [
        indicador('Serviços feitos', String(a.n), '', 'Trabalhos realizados em ' + ano + '.', variacao(a.n, b.n, anoAnt)),
        indicador('Vendido', dinheiro(a.vendido), '', 'Valor dos serviços feitos, já sem descontos.', variacao(a.vendido, b.vendido, anoAnt)),
        indicador('Ticket médio', dinheiro(a.ticket), '', 'Quanto, em média, cada serviço rende.', variacao(a.ticket, b.ticket, anoAnt)),
        indicador('Taxa de cobrança', percentagem(taxaCobranca), taxaCobranca >= 80 ? 'rl-ind--bom' : 'rl-ind--aviso',
          'Parte do vendido que já foi paga pelos clientes.'),
        indicador('Descontos dados', dinheiro(a.descontos), '', percentagem(descPc, 1) + ' do preço de tabela deixou de ser cobrado.'),
        indicador('Clientes que voltaram', nClientes ? percentagem(nVoltaram / nClientes * 100) : '—', '',
          nVoltaram + ' de ' + nClientes + ' clientes já fizeram mais de um serviço.'),
        indicador('Ainda por receber', dinheiro(porReceber), porReceber > 0 ? 'rl-ind--aviso' : 'rl-ind--bom',
          porReceber > 0 ? 'O que os clientes ainda devem (todos os anos).' : 'Nenhum cliente tem pagamentos em aberto.')
      ]));

      /* ---------- 3. O QUE OS NÚMEROS DIZEM ---------- */
      const dicas = [];
      const melhorRec = a.recMes.indexOf(Math.max.apply(null, a.recMes));
      if (a.recebido > 0) dicas.push('O mês em que mais dinheiro entrou foi ' + MESES[melhorRec] + ' (' + dinheiro(a.recMes[melhorRec]) + ').');
      if (tipos.length) {
        const topo = agrupar(a.doAno, function (s) { return s.tipo; }).sort(function (x, y) { return y.valor - x.valor; })[0];
        const parte = a.vendido > 0 ? topo.valor / a.vendido * 100 : 0;
        dicas.push('“' + topo.nome + '” é o serviço que mais fatura: ' + percentagem(parte) + ' do total vendido.' +
          (parte > 60 ? ' Depender tanto de um só serviço é arriscado; vale a pena promover os outros.' : ''));
      }
      if (a.n && b.n) dicas.push('Fez ' + (a.n >= b.n ? 'mais' : 'menos') + ' serviços do que em ' + anoAnt + ' (' + a.n + ' contra ' + b.n + ').');
      if (taxaCobranca > 0 && taxaCobranca < 80) dicas.push('Só ' + percentagem(taxaCobranca) + ' do vendido foi pago. Pedir um sinal na marcação ajuda a receber mais cedo.');
      if (descPc > 10) dicas.push('Os descontos já são ' + percentagem(descPc, 1) + ' do preço de tabela. Confirme que compensam a margem.');
      const catDesp = agrupar(despesas.filter(function (d) { return d.data.slice(0, 4) === ano; }).map(function (d) {
        return { cliente: '', tipo: d.categoria, pacote: '', valor: d.valor };
      }), function (s) { return s.tipo; }).sort(function (x, y) { return y.valor - x.valor; });
      if (catDesp.length && a.gasto > 0) dicas.push('A maior despesa é “' + catDesp[0].nome + '”: ' + percentagem(catDesp[0].valor / a.gasto * 100) + ' de tudo o que gastou.');
      if (dicas.length) {
        raiz.appendChild(U.criar('div', { class: 'rl-dicas' }, [
          U.criar('h3', { texto: 'O que os números dizem' }),
          U.criar('ul', {}, dicas.map(function (d) { return U.criar('li', { texto: d }); }))
        ]));
      }
    } else {
      /* Gestor: só contagens */
      raiz.appendChild(titulo('Resumo de ' + ano, 'Quantos serviços foram feitos e quais os mais pedidos.'));
      raiz.appendChild(U.criar('div', { class: 'rl-indicadores rl-indicadores--principais' }, [
        indicador('Serviços feitos', String(a.n), '', 'Trabalhos realizados em ' + ano + '.', variacao(a.n, b.n, anoAnt)),
        indicador('Mês mais movimentado', a.n ? MESES[melhorMesN] : '—', '', a.n ? a.porMes[melhorMesN] + ' serviços nesse mês.' : ''),
        indicador('Serviço mais pedido', tipos.length ? tipos[0].nome : '—', '', tipos.length ? tipos[0].n + ' pedidos.' : ''),
        indicador('Clientes que voltaram', nClientes ? percentagem(nVoltaram / nClientes * 100) : '—', '', nVoltaram + ' de ' + nClientes + ' clientes.')
      ]));
    }

    /* ---------- 4. GRÁFICOS ---------- */
    raiz.appendChild(titulo('Gráficos', 'Passe o rato (ou toque) numa barra para ver o valor exacto.'));
    const grade = U.criar('div', { class: 'rl-grade' });

    if (admin) {
      grade.appendChild(cartaoRelatorio('Recebido e despesas, mês a mês',
        'Compare o que entrou (dourado) com o que saiu (vermelho). O dinheiro conta no mês em que foi recebido ou gasto.',
        U.criar('div', {}, [legenda([['Recebido', ''], ['Despesas', 'mau']]),
          graficoColunas([{ nome: 'Recebido', valores: a.recMes, classe: 'rl-c-rec' }, { nome: 'Despesas', valores: a.despMes, classe: 'rl-c-desp' }], dinheiro, { rotulo: 'Recebido e despesas por mês', largura: 1000, altura: 260 })]), true));

      const lucroMes = a.recMes.map(function (v, i) { return v - a.despMes[i]; });
      grade.appendChild(cartaoRelatorio('Lucro por mês',
        'Verde: o mês deu lucro. Vermelho: gastou mais do que recebeu.',
        graficoColunas([{ nome: 'Lucro', valores: lucroMes, sinal: true }], dinheiro, { rotulo: 'Lucro por mês' })));
    }

    grade.appendChild(cartaoRelatorio('Serviços por mês',
      'Os meses mais fortes do estúdio (o melhor está destacado).',
      graficoColunas([{ nome: 'Serviços', valores: a.porMes, classe: 'rl-c-rec' }], function (v) { return v + (v === 1 ? ' serviço' : ' serviços'); },
        { destaque: a.n ? melhorMesN : -1, rotulo: 'Serviços por mês', inteiro: true })));

    grade.appendChild(cartaoRelatorio('Serviços mais pedidos',
      'Quantos pedidos teve cada tipo de serviço e a sua parte no total.',
      barrasHorizontais(tipos.map(function (t) { return { nome: t.nome, valor: t.n }; }), 'Sem serviços neste ano.', function (v) { return String(v); })));

    if (admin) {
      grade.appendChild(cartaoRelatorio('Onde está o dinheiro',
        'Quanto cada tipo de serviço faturou (já com descontos) e a sua parte no total.',
        barrasHorizontais(tipos.slice().sort(function (x, y) { return y.valor - x.valor; }).map(function (t) { return { nome: t.nome, valor: t.valor }; }),
          'Sem serviços neste ano.', dinheiro)));
    }

    grade.appendChild(cartaoRelatorio('Pacotes mais pedidos',
      'Os pacotes que os clientes mais escolhem (os 6 primeiros).',
      barrasHorizontais(pacotes.map(function (t) { return { nome: t.nome, valor: t.n }; }), 'Ainda sem pacotes registados neste ano.', function (v) { return String(v); })));

    if (admin) {
      const gastosCat = {};
      despesas.filter(function (d) { return d.data.slice(0, 4) === ano; }).forEach(function (d) { gastosCat[d.categoria] = (gastosCat[d.categoria] || 0) + d.valor; });
      grade.appendChild(cartaoRelatorio('Para onde vai o dinheiro',
        'As despesas do ano por categoria.',
        barrasHorizontais(Object.keys(gastosCat).map(function (k) { return { nome: k, valor: gastosCat[k] }; }).sort(function (x, y) { return y.valor - x.valor; }),
          'Sem despesas neste ano.', dinheiro)));

      // Cobrança: recebido vs em falta dos serviços do ano
      const falta = Math.max(0, a.vendido - a.cobradoDoAno);
      const pagoPc = a.vendido > 0 ? a.cobradoDoAno / a.vendido * 100 : 0;
      const fioPago = U.criar('span', { class: 'rl-emp rl-emp--pago' });
      fioPago.style.width = pagoPc + '%';
      grade.appendChild(cartaoRelatorio('Estado das cobranças',
        'Dos serviços feitos em ' + ano + ': quanto já foi pago e quanto falta.',
        U.criar('div', {}, [
          U.criar('div', { class: 'rl-emp' }, [fioPago]),
          U.criar('div', { class: 'rl-emp__nums' }, [
            U.criar('span', {}, [U.criar('i', { class: 'bom' }), 'Pago: ' + dinheiro(a.cobradoDoAno)]),
            U.criar('span', {}, [U.criar('i', { class: 'neutro' }), 'Falta: ' + dinheiro(falta)])
          ])
        ])));
    }
    raiz.appendChild(grade);

    /* ---------- 5. DETALHE ---------- */
    if (admin) {
      const tabela = U.criar('table', { class: 'rl-tabela' });
      tabela.appendChild(U.criar('thead', {}, [U.criar('tr', {}, ['Mês', 'Serviços', 'Recebido', 'Despesas', 'Lucro'].map(function (t) { return U.criar('th', { texto: t }); }))]));
      const corpo = U.criar('tbody');
      MESES.forEach(function (m, i) {
        const l = a.recMes[i] - a.despMes[i];
        corpo.appendChild(U.criar('tr', {}, [
          U.criar('td', { texto: m }), U.criar('td', { texto: String(a.porMes[i]) }),
          U.criar('td', { texto: dinheiro(a.recMes[i]) }), U.criar('td', { texto: dinheiro(a.despMes[i]) }),
          U.criar('td', { class: l < 0 ? 'rl-neg' : 'rl-pos', texto: (l < 0 ? '−' : '') + dinheiro(Math.abs(l)) })
        ]));
      });
      corpo.appendChild(U.criar('tr', { class: 'rl-tabela__total' }, [
        U.criar('td', { texto: 'Total ' + ano }), U.criar('td', { texto: String(a.n) }),
        U.criar('td', { texto: dinheiro(a.recebido) }), U.criar('td', { texto: dinheiro(a.gasto) }),
        U.criar('td', { class: a.lucro < 0 ? 'rl-neg' : 'rl-pos', texto: (a.lucro < 0 ? '−' : '') + dinheiro(Math.abs(a.lucro)) })
      ]));
      tabela.appendChild(corpo);
      raiz.appendChild(titulo('Detalhe mês a mês'));
      raiz.appendChild(U.criar('div', { class: 'rl-tabela-caixa' }, [tabela]));

      const devedores = servicos.filter(function (s) { return s.valor - s.pago > 0; })
        .sort(function (x, y) { return (y.valor - y.pago) - (x.valor - x.pago); });
      raiz.appendChild(titulo('Quanto falta receber', 'Serviços de todos os anos com pagamento em aberto, do maior para o menor.'));
      const lista = U.criar('div', { class: 'rl-devedores' });
      if (!devedores.length) lista.appendChild(vazio('Está tudo pago. Nenhum cliente deve nada ao estúdio.'));
      devedores.forEach(function (s) {
        lista.appendChild(U.criar('div', { class: 'rl-divida' }, [
          U.criar('span', {}, [U.criar('strong', { texto: s.cliente }), document.createTextNode(' · ' + s.tipo + ' · ' + dataCurta(s.data))]),
          U.criar('strong', { class: 'rl-divida__valor', texto: dinheiro(s.valor - s.pago) })
        ]));
      });
      raiz.appendChild(lista);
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
