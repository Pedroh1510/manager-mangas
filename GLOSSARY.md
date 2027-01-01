# manager-mangas

Acompanha mangás em várias fontes da web, descobre capítulos novos e os baixa.

## Language

**Mangá**:
Obra acompanhada pelo sistema, independente de onde é lida.
_Avoid_: obra, título

**Conector**:
Integração com um site-fonte de mangás (ex.: wicomix, mangeek).
_Avoid_: plugin, engine

**Conector desligado**:
Conector posto fora de uso para todos os mangás de uma vez; nada o consulta enquanto estiver assim, e religá-lo devolve cada link ao estado que tinha. Suas capas já guardadas continuam visíveis, sem nenhum pedido ao site.
_Avoid_: conector inativo, link inativo

**Link de conector**:
Associação de um mangá a uma obra específica dentro de um conector; um mangá pode ter vários.
_Avoid_: mangaConnector, fonte do mangá

**Catálogo**:
Lista de obras disponíveis num conector, guardada localmente e renovada periodicamente.

**Capa de referência**:
Capa de um Link de conector já ligado ao mangá, usada para comparar com as capas de um Catálogo; a que mais se parece é a que deu origem à Sugestão de link.

**Título de referência**:
Título do mangá, um título alternativo dele ou o título de um Link de conector, comparado com os títulos de um item do Catálogo.

**Sugestão recusada**:
Sugestão de link que você recusou; ela não volta sozinha quando as sugestões são recalculadas, só com Desfazer.

**Descoberta de capítulos**:
Consulta aos links ativos de um mangá para registrar capítulos ainda desconhecidos.
_Avoid_: buscar capítulos, update de capítulos

**Carência**:
Tempo, contado da publicação no site-fonte, em que um capítulo novo de um conector ainda não é registrado; serve para não pegar capítulo postado antes da tradução.
_Avoid_: quarentena, delay, atraso

**Volume**:
Número que identifica um capítulo dentro do mangá; dois links nunca registram o mesmo volume.
_Avoid_: número do capítulo

**Primeira fonte a responder**:
Regra de precedência: quando vários links trazem o mesmo volume, fica o do link cuja resposta chegou primeiro.
_Avoid_: prioridade de conector, ordem alfabética

**Capítulo segurado**:
Volume novo que a descoberta não registra porque há buraco entre ele e o maior volume conhecido abaixo; sai sozinho quando o buraco fecha ou outra fonte lista o volume.
_Avoid_: quarentena, suspeito pendente

**Capítulo bloqueado**:
Capítulo específico de um link que a descoberta nunca registra, até ser desbloqueado no ADM.
_Avoid_: blacklist, ignorado

**Página vazia**:
Página baixada sem conteúdo nenhum: a imagem inteira é transparente ou de uma cor só.
_Avoid_: página preta, página em branco

**Capítulo vazio**:
Capítulo em que mais da metade das páginas baixadas são páginas vazias; não é salvo e vira capítulo bloqueado no link de onde veio.
_Avoid_: capítulo em branco, capítulo preto, capítulo corrompido
