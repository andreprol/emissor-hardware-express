'use strict';

const { montarDPS, CNAE_PARA_CTN, montarPedRegEvento } = require('./nfse-nacional.cjs');

// ── Fixtures ──────────────────────────────────────────────────────────────────

const configEmpresaBase = { cnpj: '61.864.221/0001-00' };

function dadosBase(cnae) {
  return {
    naturezaOp: 'Prestação de Serviço',
    infAdicional: '',
    tomador: {
      doc: '123.456.789-00',
      nome: 'Cliente Teste',
      cep: '22410-002',
      logradouro: 'Rua Teste',
      numero: '1',
      bairro: 'Centro',
    },
    servico: {
      cnae,
      valor: '500.00',
      discriminacao: 'Serviço de teste',
      issRetido: '2',
      aliquotaIss: '5',
    },
  };
}

describe('montarDPS — mapeamento de CNAE pra código de serviço', () => {
  test('CNAE mapeado (suporte técnico, 6209100) monta DPS com cTribNac/cTribMun/cNBS corretos', () => {
    const { xml, dpsId } = montarDPS({ dados: dadosBase('6209100'), configEmpresa: configEmpresaBase, nDPS: 1, tpAmb: 2 });
    expect(dpsId).toHaveLength(45);
    expect(xml).toContain('<cTribNac>010701</cTribNac>');
    expect(xml).toContain('<cTribMun>001</cTribMun>');
    expect(xml).toContain('<cNBS>115013000</cNBS>');
  });

  test('CNAE sem mapeamento (consultoria TI, 6204000 — não está na tabela) bloqueia em vez de chutar código', () => {
    expect(CNAE_PARA_CTN['6204000']).toBeUndefined(); // confirma a premissa do teste
    expect(() => montarDPS({ dados: dadosBase('6204000'), configEmpresa: configEmpresaBase, nDPS: 2, tpAmb: 2 }))
      .toThrow(/CNAE 6204000 sem código de serviço.*mapeado/);
  });

  test('CNAE vazio também bloqueia, em vez de cair num código-padrão arbitrário', () => {
    expect(() => montarDPS({ dados: dadosBase(''), configEmpresa: configEmpresaBase, nDPS: 3, tpAmb: 2 }))
      .toThrow(/CNAE \(vazio\) sem código de serviço/);
  });
});

describe('montarPedRegEvento — evento de cancelamento (pedRegEvento/e101101)', () => {
  const chaveValida = '3'.repeat(50); // só precisa ter 50 dígitos pro teste de forma
  const cnpjValido   = '61864221000100';
  const motivoValido = 'Código de tributação informado errado';

  test('[happy path] monta XML com Id, chNFSe, cMotivo e xMotivo corretos', () => {
    const { xml, idPedReg } = montarPedRegEvento({ chaveAcesso: chaveValida, cnpjAutor: cnpjValido, xMotivo: motivoValido, tpAmb: 2 });
    expect(idPedReg).toBe(`PRE${chaveValida}101101`);
    expect(idPedReg).toHaveLength(59);
    expect(xml).toContain(`<infPedReg Id="${idPedReg}">`);
    expect(xml).toContain(`<chNFSe>${chaveValida}</chNFSe>`);
    expect(xml).toContain(`<CNPJAutor>${cnpjValido}</CNPJAutor>`);
    expect(xml).toContain('<tpAmb>2</tpAmb>');
    expect(xml).toContain('<e101101>');
    expect(xml).toContain('<xDesc>Cancelamento de NFS-e</xDesc>');
    expect(xml).toContain('<cMotivo>1</cMotivo>');
    expect(xml).toContain(`<xMotivo>${motivoValido}</xMotivo>`);
  });

  test('[input inválido] chaveAcesso com tamanho ≠ 50 dígitos bloqueia, nunca gera Id fora do padrão PRE[0-9]{56}', () => {
    expect(() => montarPedRegEvento({ chaveAcesso: '123', cnpjAutor: cnpjValido, xMotivo: motivoValido, tpAmb: 2 }))
      .toThrow(/chaveAcesso inválida.*50 dígitos/);
  });

  test('[input inválido] CNPJ do autor ausente/incompleto bloqueia', () => {
    expect(() => montarPedRegEvento({ chaveAcesso: chaveValida, cnpjAutor: '123', xMotivo: motivoValido, tpAmb: 2 }))
      .toThrow(/CNPJ do autor do evento inválido/);
  });

  test('[input inválido] xMotivo curto (< 15 chars, mínimo do schema TSMotivo) bloqueia', () => {
    expect(() => montarPedRegEvento({ chaveAcesso: chaveValida, cnpjAutor: cnpjValido, xMotivo: 'curto demais', tpAmb: 2 }))
      .toThrow(/xMotivo deve ter entre 15 e 255 caracteres/);
  });

  test('[input inválido] xMotivo longo demais (> 255 chars, máximo do schema TSMotivo) bloqueia', () => {
    expect(() => montarPedRegEvento({ chaveAcesso: chaveValida, cnpjAutor: cnpjValido, xMotivo: 'x'.repeat(256), tpAmb: 2 }))
      .toThrow(/xMotivo deve ter entre 15 e 255 caracteres/);
  });

  test('[edge case] xMotivo com caracteres XML especiais é escapado', () => {
    const { xml } = montarPedRegEvento({ chaveAcesso: chaveValida, cnpjAutor: cnpjValido, xMotivo: 'Erro & código < errado > "tributação"', tpAmb: 1 });
    expect(xml).not.toContain('Erro & código');
    expect(xml).toContain('Erro &amp; código &lt;');
  });

  test('[ordem] elementos de infPedReg seguem a sequência exigida pelo XSD (tpAmb, verAplic, dhEvento, CNPJAutor, chNFSe, e101101)', () => {
    const { xml } = montarPedRegEvento({ chaveAcesso: chaveValida, cnpjAutor: cnpjValido, xMotivo: motivoValido, tpAmb: 2 });
    const ordem = ['<tpAmb>', '<verAplic>', '<dhEvento>', '<CNPJAutor>', '<chNFSe>', '<e101101>'];
    const indices = ordem.map(tag => xml.indexOf(tag));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
    indices.forEach(i => expect(i).toBeGreaterThan(-1));
  });
});
