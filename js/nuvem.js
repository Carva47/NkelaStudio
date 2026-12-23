/* ==========================================================================
   nuvem.js  —  LIGAÇÃO ÀS FOTOS E ESCOLHAS DOS CLIENTES
   --------------------------------------------------------------------------
   Usado pelas páginas cliente.html (cliente) e admin.html (estúdio).
   Oferece sempre as MESMAS funções, venha a informação de onde vier:

     • Com "nuvem.url" e "nuvem.chavePublica" preenchidos em config.js
       → fala com o Supabase (as fotos e escolhas ficam guardadas a sério).
     • Sem esses dados → MODO DEMONSTRAÇÃO: tudo fica só no navegador
       (localStorage), com uma galeria de exemplo, para experimentar o ecrã.

   Todas as funções devolvem uma Promise (funcionam com "await").

   FUNÇÕES DO CLIENTE
     abrir(codigo)               → { cliente, titulo, limite, estado, observacoes, fotos[] }
     marcar(codigo, fotoId, sim) → número de fotos escolhidas até agora
     finalizar(codigo, notas)    → número de fotos escolhidas

   FUNÇÕES DO ESTÚDIO (administração)
     entrar(email, senha) / sair() / temSessao()
     listar()                    → todas as galerias, com contagens
     criar({cliente, titulo, limite, codigo})
     adicionarFoto(galeriaId, {miniatura, imagem, nome, ordem})   (Blob + nome original)
     fotos(galeriaId)            → fotos da galeria (com nome original e se foi escolhida)
     reabrir(galeriaId) / apagar(galeriaId)

   Cada foto devolvida tem: { id, miniatura, imagem, nome, selecionada }
   ========================================================================== */

(function () {
  'use strict';

  window.Estudio = window.Estudio || {};

  const cfg = (window.ESTUDIO_CONFIG && window.ESTUDIO_CONFIG.nuvem) || {};
  const PASTA = 'fotos-clientes';   // nome da pasta de fotos no Supabase (ver supabase/schema.sql)
  const VERSAO_SUPABASE = '2.45.4'; // versão da biblioteca do Supabase carregada quando for preciso


  /* ======================================================================
     UTILITÁRIOS
     ====================================================================== */

  /** Põe o código em maiúsculas e sem espaços (o cliente pode escrever "nk-abc 123") */
  function limparCodigo(codigo) {
    return String(codigo || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  /** Cria um erro com um "tipo" que o ecrã sabe traduzir: codigo | limite | fechada | rede */
  function erro(tipo, mensagem) {
    const e = new Error(mensagem || tipo);
    e.tipo = tipo;
    return e;
  }

  /** Código novo, fácil de ler em voz alta: sem 0/O nem 1/I/L */
  function gerarCodigo() {
    const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    let codigo = 'NK-';
    bytes.forEach(function (b) { codigo += letras[b % letras.length]; });
    return codigo;
  }

  function uuid() {
    return (crypto.randomUUID && crypto.randomUUID()) ||
      'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }


  /* ======================================================================
     MODO DEMONSTRAÇÃO (dados no navegador)
     ====================================================================== */

  function criarDemonstracao() {
    const CHAVE = 'nk_demo_nuvem_v1';

    function lerTudo() {
      try {
        const guardado = JSON.parse(localStorage.getItem(CHAVE));
        if (guardado && guardado.galerias) return guardado;
      } catch (e) { /* sem dados ainda */ }
      return semear();
    }

    function gravar(dados) {
      try {
        localStorage.setItem(CHAVE, JSON.stringify(dados));
      } catch (e) {
        throw erro('espaco', 'O modo demonstração guarda tudo no navegador e o espaço acabou. Apague uma galeria de teste.');
      }
    }

    /** Galeria de exemplo, com fotos do próprio portefólio */
    function semear() {
      const exemplos = [
        'noivados-5', 'casamentos-8', 'noivados-12', 'casamentos-20', 'gestantes-3', 'gestantes-11',
        'aniversarios-6', 'kids-4', 'kids-9', 'casamentos-31', 'noivados-20', 'chapanelas-4'
      ];
      const dados = {
        galerias: [{
          id: uuid(), codigo: 'NK-DEMO23', cliente: 'Cliente de demonstração',
          titulo: 'Sessão de exemplo', limite: 6, estado: 'aberta', observacoes: '',
          criada_em: new Date().toISOString(), enviada_em: null,
          fotos: exemplos.map(function (nome, i) {
            return {
              id: uuid(), nome: 'IMG_' + (1000 + i * 7) + '.jpg', ordem: i, selecionada: false,
              imagem: 'img/portfolio/' + nome + '.webp',
              miniatura: 'img/portfolio/miniaturas/' + nome + '.webp'
            };
          })
        }]
      };
      try { localStorage.setItem(CHAVE, JSON.stringify(dados)); } catch (e) { /* ignora */ }
      return dados;
    }

    function acharPorCodigo(dados, codigo) {
      const c = limparCodigo(codigo);
      return dados.galerias.find(function (g) { return g.codigo === c; });
    }
    function acharPorId(dados, id) {
      return dados.galerias.find(function (g) { return g.id === id; });
    }
    function contar(g) {
      return g.fotos.filter(function (f) { return f.selecionada; }).length;
    }
    function aBlob2Url(blob) {
      return new Promise(function (resolve, reject) {
        const leitor = new FileReader();
        leitor.onload = function () { resolve(leitor.result); };
        leitor.onerror = reject;
        leitor.readAsDataURL(blob);
      });
    }

    return {
      demonstracao: true,

      abrir: function (codigo) {
        const g = acharPorCodigo(lerTudo(), codigo);
        if (!g) return Promise.reject(erro('codigo'));
        return Promise.resolve({
          cliente: g.cliente, titulo: g.titulo, limite: g.limite, estado: g.estado,
          observacoes: g.observacoes,
          fotos: g.fotos.slice().sort(function (a, b) { return a.ordem - b.ordem; })
        });
      },

      marcar: function (codigo, fotoId, marcada) {
        const dados = lerTudo();
        const g = acharPorCodigo(dados, codigo);
        if (!g) return Promise.reject(erro('codigo'));
        if (g.estado !== 'aberta') return Promise.reject(erro('fechada'));
        const foto = g.fotos.find(function (f) { return f.id === fotoId; });
        if (!foto) return Promise.reject(erro('codigo'));
        if (marcada && !foto.selecionada && contar(g) >= g.limite) return Promise.reject(erro('limite'));
        foto.selecionada = !!marcada;
        gravar(dados);
        return Promise.resolve(contar(g));
      },

      finalizar: function (codigo, notas) {
        const dados = lerTudo();
        const g = acharPorCodigo(dados, codigo);
        if (!g) return Promise.reject(erro('codigo'));
        if (g.estado !== 'aberta') return Promise.reject(erro('fechada'));
        g.estado = 'enviada';
        g.enviada_em = new Date().toISOString();
        g.observacoes = String(notas || '').slice(0, 1000);
        gravar(dados);
        return Promise.resolve(contar(g));
      },

      entrar: function (email, senha) {
        if (!email || !senha) return Promise.reject(erro('login'));
        sessionStorage.setItem('nk_demo_admin', '1');
        return Promise.resolve();
      },
      sair: function () { sessionStorage.removeItem('nk_demo_admin'); return Promise.resolve(); },
      temSessao: function () { return Promise.resolve(sessionStorage.getItem('nk_demo_admin') === '1'); },

      listar: function () {
        return Promise.resolve(lerTudo().galerias.map(function (g) {
          return {
            id: g.id, codigo: g.codigo, cliente: g.cliente, titulo: g.titulo, limite: g.limite,
            estado: g.estado, criada_em: g.criada_em, enviada_em: g.enviada_em,
            observacoes: g.observacoes, total: g.fotos.length, escolhidas: contar(g)
          };
        }).reverse());
      },

      criar: function (d) {
        const dados = lerTudo();
        const codigo = limparCodigo(d.codigo) || gerarCodigo();
        if (acharPorCodigo(dados, codigo)) return Promise.reject(erro('repetido'));
        const g = {
          id: uuid(), codigo: codigo, cliente: d.cliente, titulo: d.titulo || '',
          limite: Number(d.limite) || 30, estado: 'aberta', observacoes: '',
          criada_em: new Date().toISOString(), enviada_em: null, fotos: []
        };
        dados.galerias.push(g);
        gravar(dados);
        return Promise.resolve({ id: g.id, codigo: g.codigo });
      },

      adicionarFoto: function (galeriaId, foto) {
        return Promise.all([aBlob2Url(foto.miniatura), aBlob2Url(foto.imagem)]).then(function (urls) {
          const dados = lerTudo();
          const g = acharPorId(dados, galeriaId);
          if (!g) throw erro('codigo');
          g.fotos.push({
            id: uuid(), nome: foto.nome, ordem: foto.ordem, selecionada: false,
            miniatura: urls[0], imagem: urls[1]
          });
          gravar(dados);
        });
      },

      fotos: function (galeriaId) {
        const g = acharPorId(lerTudo(), galeriaId);
        return Promise.resolve(g ? g.fotos.slice().sort(function (a, b) { return a.ordem - b.ordem; }) : []);
      },

      reabrir: function (galeriaId) {
        const dados = lerTudo();
        const g = acharPorId(dados, galeriaId);
        if (g) { g.estado = 'aberta'; g.enviada_em = null; gravar(dados); }
        return Promise.resolve();
      },

      apagar: function (galeriaId) {
        const dados = lerTudo();
        dados.galerias = dados.galerias.filter(function (g) { return g.id !== galeriaId; });
        gravar(dados);
        return Promise.resolve();
      }
    };
  }


  /* ======================================================================
     SUPABASE (modo a sério)
     ====================================================================== */

  function criarSupabase() {
    let promessaCliente = null;
    const base = cfg.url.replace(/\/+$/, '');
    const urlPublica = base + '/storage/v1/object/public/' + PASTA + '/';

    /** Carrega a biblioteca do Supabase (só nestas páginas) e cria a ligação, uma única vez */
    function cliente() {
      if (promessaCliente) return promessaCliente;
      promessaCliente = new Promise(function (resolve, reject) {
        function criar() { resolve(window.supabase.createClient(base, cfg.chavePublica)); }
        if (window.supabase && window.supabase.createClient) return criar();
        const s = document.createElement('script');
        s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@' + VERSAO_SUPABASE + '/dist/umd/supabase.min.js';
        s.onload = criar;
        s.onerror = function () { promessaCliente = null; reject(erro('rede', 'Não foi possível carregar o serviço.')); };
        document.head.appendChild(s);
      });
      return promessaCliente;
    }

    /** Traduz o erro do Supabase para um "tipo" que o ecrã conhece */
    function traduzir(e) {
      const msg = (e && e.message) || '';
      if (/limite/.test(msg)) return erro('limite');
      if (/fechada/.test(msg)) return erro('fechada');
      if (/codigo/.test(msg)) return erro('codigo');
      if (/Invalid login|invalid_credentials|Invalid credentials/i.test(msg)) return erro('login');
      if (/fetch|network|Failed/i.test(msg)) return erro('rede', msg);
      return erro('outro', msg);
    }

    function comTraducao(promessa) {
      return promessa.then(function (r) {
        if (r && r.error) throw traduzir(r.error);
        return r;
      }, function (e) { throw e.tipo ? e : traduzir(e); });
    }

    function urlsDaFoto(caminho) {
      return { imagem: urlPublica + caminho, miniatura: urlPublica + caminho.replace(/\.webp$/, '_m.webp') };
    }

    return {
      demonstracao: false,

      abrir: function (codigo) {
        return cliente().then(function (sb) {
          return comTraducao(sb.rpc('abrir_galeria', { p_codigo: limparCodigo(codigo) }));
        }).then(function (r) {
          if (!r.data) throw erro('codigo');
          const g = r.data;
          g.fotos = (g.fotos || []).map(function (f) {
            const u = urlsDaFoto(f.caminho);
            return { id: f.id, selecionada: f.selecionada, imagem: u.imagem, miniatura: u.miniatura };
          });
          return g;
        });
      },

      marcar: function (codigo, fotoId, marcada) {
        return cliente().then(function (sb) {
          return comTraducao(sb.rpc('guardar_selecao', { p_codigo: limparCodigo(codigo), p_foto: fotoId, p_marcada: !!marcada }));
        }).then(function (r) { return r.data; });
      },

      finalizar: function (codigo, notas) {
        return cliente().then(function (sb) {
          return comTraducao(sb.rpc('finalizar_selecao', { p_codigo: limparCodigo(codigo), p_observacoes: notas || '' }));
        }).then(function (r) { return r.data; });
      },

      entrar: function (email, senha) {
        return cliente().then(function (sb) {
          return comTraducao(sb.auth.signInWithPassword({ email: email, password: senha }));
        }).then(function () {});
      },
      sair: function () {
        return cliente().then(function (sb) { return sb.auth.signOut(); }).then(function () {});
      },
      temSessao: function () {
        return cliente().then(function (sb) { return sb.auth.getSession(); })
          .then(function (r) { return !!(r.data && r.data.session); }, function () { return false; });
      },

      listar: function () {
        return cliente().then(function (sb) {
          return comTraducao(sb.from('galerias').select('*, fotos(id, selecionada)').order('criada_em', { ascending: false }));
        }).then(function (r) {
          return r.data.map(function (g) {
            const fotos = g.fotos || [];
            return {
              id: g.id, codigo: g.codigo, cliente: g.cliente, titulo: g.titulo, limite: g.limite,
              estado: g.estado, criada_em: g.criada_em, enviada_em: g.enviada_em, observacoes: g.observacoes,
              total: fotos.length,
              escolhidas: fotos.filter(function (f) { return f.selecionada; }).length
            };
          });
        });
      },

      criar: function (d) {
        const codigo = limparCodigo(d.codigo) || gerarCodigo();
        return cliente().then(function (sb) {
          return sb.from('galerias').insert({
            codigo: codigo, cliente: d.cliente, titulo: d.titulo || null, limite: Number(d.limite) || 30
          }).select().single();
        }).then(function (r) {
          if (r.error) throw (/duplicate|unique/i.test(r.error.message) ? erro('repetido') : traduzir(r.error));
          return { id: r.data.id, codigo: r.data.codigo };
        });
      },

      adicionarFoto: function (galeriaId, foto) {
        const nome = uuid();
        const caminho = galeriaId + '/' + nome + '.webp';
        const caminhoMini = galeriaId + '/' + nome + '_m.webp';
        function opcoes(blob) { return { contentType: blob.type || 'image/webp', cacheControl: '31536000', upsert: false }; }
        let sbGlobal;
        return cliente().then(function (sb) {
          sbGlobal = sb;
          return Promise.all([
            sb.storage.from(PASTA).upload(caminho, foto.imagem, opcoes(foto.imagem)),
            sb.storage.from(PASTA).upload(caminhoMini, foto.miniatura, opcoes(foto.miniatura))
          ]);
        }).then(function (rs) {
          const falha = rs.find(function (r) { return r.error; });
          if (falha) throw traduzir(falha.error);
          return sbGlobal.from('fotos').insert({
            galeria_id: galeriaId, caminho: caminho, nome_original: foto.nome, ordem: foto.ordem
          });
        }).then(function (r) { if (r.error) throw traduzir(r.error); });
      },

      fotos: function (galeriaId) {
        return cliente().then(function (sb) {
          return comTraducao(sb.from('fotos').select('*').eq('galeria_id', galeriaId).order('ordem').order('id'));
        }).then(function (r) {
          return r.data.map(function (f) {
            const u = urlsDaFoto(f.caminho);
            return { id: f.id, nome: f.nome_original, ordem: f.ordem, selecionada: f.selecionada,
                     imagem: u.imagem, miniatura: u.miniatura };
          });
        });
      },

      reabrir: function (galeriaId) {
        return cliente().then(function (sb) {
          return comTraducao(sb.from('galerias').update({ estado: 'aberta', enviada_em: null }).eq('id', galeriaId));
        }).then(function () {});
      },

      apagar: function (galeriaId) {
        let sbGlobal;
        return cliente().then(function (sb) {
          sbGlobal = sb;
          return comTraducao(sb.from('fotos').select('caminho').eq('galeria_id', galeriaId));
        }).then(function (r) {
          const ficheiros = [];
          r.data.forEach(function (f) { ficheiros.push(f.caminho, f.caminho.replace(/\.webp$/, '_m.webp')); });
          return ficheiros.length ? sbGlobal.storage.from(PASTA).remove(ficheiros) : null;
        }).then(function () {
          return comTraducao(sbGlobal.from('galerias').delete().eq('id', galeriaId));
        }).then(function () {});
      }
    };
  }


  Estudio.nuvem = (cfg.url && cfg.chavePublica) ? criarSupabase() : criarDemonstracao();
  Estudio.nuvem.gerarCodigo = gerarCodigo;
  Estudio.nuvem.limparCodigo = limparCodigo;
})();
