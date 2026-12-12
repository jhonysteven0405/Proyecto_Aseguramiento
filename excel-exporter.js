/**
 * EXCEL & CSV EXPORTER — Sistema de Aseguramiento en Salud (Sapuyes)
 * Módulo UMD (Universal Module Definition) para generación nativa de archivos Excel (.xlsx) y CSV
 * Compatible con Node.js (Backend) y navegadores web modernos (Frontend) sin dependencias externas.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ExcelExporter = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const textEncoder = (typeof TextEncoder !== 'undefined') ? new TextEncoder() : {
    encode: function (str) {
      if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8');
      const utf8 = unescape(encodeURIComponent(str));
      const arr = new Uint8Array(utf8.length);
      for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
      return arr;
    }
  };

  // Tabla CRC32 para archivos ZIP
  const crcTable = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(uint8) {
    let crc = 0 ^ (-1);
    for (let i = 0; i < uint8.length; i++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ uint8[i]) & 0xFF];
    }
    return ((crc ^ (-1)) >>> 0);
  }

  /**
   * Crea un contenedor ZIP válido (método STORE - sin compresión adicional)
   * Compatible con especificación PKWARE e interpretable por Microsoft Excel, LibreOffice y Google Sheets.
   */
  function createZip(files) {
    const fileEntries = files.map(f => {
      const nameBytes = textEncoder.encode(f.name);
      let dataBytes;
      if (typeof f.data === 'string') {
        dataBytes = textEncoder.encode(f.data);
      } else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(f.data)) {
        dataBytes = new Uint8Array(f.data.buffer, f.data.byteOffset, f.data.length);
      } else if (f.data instanceof Uint8Array) {
        dataBytes = f.data;
      } else {
        dataBytes = new Uint8Array(f.data);
      }
      const crc = crc32(dataBytes);
      return { name: f.name, nameBytes, dataBytes, crc, size: dataBytes.length };
    });

    let totalSize = 0;
    fileEntries.forEach(f => {
      totalSize += 30 + f.nameBytes.length + f.size; // Local File Header + Data
      totalSize += 46 + f.nameBytes.length;          // Central Directory Header
    });
    totalSize += 22; // End of Central Directory Record

    const buffer = new ArrayBuffer(totalSize);
    const view = new DataView(buffer);
    const u8 = new Uint8Array(buffer);

    let offset = 0;
    const centralDirOffsets = [];

    // 1. Escribir Encabezados Locales y Datos
    fileEntries.forEach(f => {
      centralDirOffsets.push(offset);
      view.setUint32(offset, 0x04034b50, true); // Firma cabecera local
      view.setUint16(offset + 4, 20, true);     // Versión mínima requerida (2.0)
      view.setUint16(offset + 6, 0x0800, true); // Flags: UTF-8 en nombres
      view.setUint16(offset + 8, 0, true);      // Método de compresión: 0 (Store)
      view.setUint16(offset + 10, 0, true);     // Hora modificación DOS
      view.setUint16(offset + 12, 0, true);     // Fecha modificación DOS
      view.setUint32(offset + 14, f.crc, true); // CRC-32
      view.setUint32(offset + 18, f.size, true);// Tamaño comprimido
      view.setUint32(offset + 22, f.size, true);// Tamaño sin comprimir
      view.setUint16(offset + 26, f.nameBytes.length, true); // Longitud nombre
      view.setUint16(offset + 28, 0, true);     // Longitud campos extra
      u8.set(f.nameBytes, offset + 30);
      offset += 30 + f.nameBytes.length;
      u8.set(f.dataBytes, offset);
      offset += f.size;
    });

    const centralDirStart = offset;

    // 2. Escribir Encabezados de Directorio Central
    fileEntries.forEach((f, idx) => {
      const localHeaderOffset = centralDirOffsets[idx];
      view.setUint32(offset, 0x02014b50, true); // Firma cabecera directorio central
      view.setUint16(offset + 4, 20, true);     // Versión creada por
      view.setUint16(offset + 6, 20, true);     // Versión requerida para extraer
      view.setUint16(offset + 8, 0x0800, true); // Flags: UTF-8
      view.setUint16(offset + 10, 0, true);     // Método compresión 0
      view.setUint16(offset + 12, 0, true);     // Hora DOS
      view.setUint16(offset + 14, 0, true);     // Fecha DOS
      view.setUint32(offset + 16, f.crc, true); // CRC-32
      view.setUint32(offset + 20, f.size, true);// Tamaño comprimido
      view.setUint32(offset + 24, f.size, true);// Tamaño sin comprimir
      view.setUint16(offset + 28, f.nameBytes.length, true); // Longitud nombre
      view.setUint16(offset + 30, 0, true);     // Longitud extra
      view.setUint16(offset + 32, 0, true);     // Longitud comentario
      view.setUint16(offset + 34, 0, true);     // Número de disco
      view.setUint16(offset + 36, 0, true);     // Atributos internos
      view.setUint32(offset + 38, 0, true);     // Atributos externos
      view.setUint32(offset + 42, localHeaderOffset, true); // Desplazamiento local
      u8.set(f.nameBytes, offset + 46);
      offset += 46 + f.nameBytes.length;
    });

    const centralDirSize = offset - centralDirStart;

    // 3. Escribir Registro Final de Directorio Central (EOCD)
    view.setUint32(offset, 0x06054b50, true); // Firma EOCD
    view.setUint16(offset + 4, 0, true);      // Número de disco
    view.setUint16(offset + 6, 0, true);      // Disco inicio directorio
    view.setUint16(offset + 8, fileEntries.length, true);  // Entradas en este disco
    view.setUint16(offset + 10, fileEntries.length, true); // Total entradas
    view.setUint32(offset + 12, centralDirSize, true);     // Tamaño directorio central
    view.setUint32(offset + 16, centralDirStart, true);    // Desplazamiento directorio central
    view.setUint16(offset + 20, 0, true);     // Longitud comentario

    return u8;
  }

  function escapeXml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function getColName(colIndex) {
    let colName = '';
    let temp = colIndex;
    while (temp >= 0) {
      colName = String.fromCharCode((temp % 26) + 65) + colName;
      temp = Math.floor(temp / 26) - 1;
    }
    return colName;
  }

  function normalizarDetalle(detalle) {
    if (!detalle) return {};
    if (typeof detalle === 'string') {
      try {
        return JSON.parse(detalle);
      } catch (e) {
        return { dato: detalle };
      }
    }
    return typeof detalle === 'object' ? detalle : {};
  }

  /**
   * Fecha AAAA-MM-DD → DD/MM/AAAA (el mismo formato que muestra la aplicación en pantalla).
   */
  function formatearFecha(valor) {
    if (!valor) return '';
    const s = String(valor);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  /**
   * Formatea los datos específicos del módulo a un texto conciso y ordenado
   */
  function formatearDetalle(tipo, detalleRaw) {
    const detalle = normalizarDetalle(detalleRaw);
    if (!detalle || Object.keys(detalle).length === 0) return 'Sin detalles adicionales';
    const partes = [];
    if (tipo === 'Novedad') {
      if (detalle.tipoNovedad) partes.push(`Tipo: ${detalle.tipoNovedad}`);
      if (detalle.eps) partes.push(`EPS: ${detalle.eps}`);
      if (detalle.soporte) partes.push(`Soporte: ${detalle.soporte}`);
    } else if (tipo === 'Afiliación') {
      if (detalle.regimen) partes.push(`Régimen: ${detalle.regimen}`);
      if (detalle.eps) partes.push(`EPS: ${detalle.eps}`);
      if (detalle.tipoAfiliado) partes.push(`Afiliado: ${detalle.tipoAfiliado}`);
      if (detalle.grupoSisben) partes.push(`Sisbén: ${detalle.grupoSisben}`);
    } else if (tipo === 'Movilidad') {
      if (detalle.regimenOrigen || detalle.regimenDestino) {
        partes.push(`Cambio: ${detalle.regimenOrigen || '?'} → ${detalle.regimenDestino || '?'}`);
      }
      if (detalle.eps) partes.push(`EPS: ${detalle.eps}`);
      if (detalle.motivo) partes.push(`Motivo: ${detalle.motivo}`);
    } else if (tipo === 'Portabilidad') {
      if (detalle.municipioOrigen || detalle.municipioReceptor) {
        partes.push(`Trayecto: ${detalle.municipioOrigen || '?'} → ${detalle.municipioReceptor || '?'}`);
      }
      if (detalle.eps) partes.push(`EPS: ${detalle.eps}`);
      if (detalle.fechaInicio) {
        partes.push(`Vigencia: ${formatearFecha(detalle.fechaInicio)}${detalle.fechaFin ? ' al ' + formatearFecha(detalle.fechaFin) : ' (indefinida)'}`);
      }
      if (detalle.motivo) partes.push(`Motivo: ${detalle.motivo}`);
    } else {
      for (const [k, v] of Object.entries(detalle)) {
        if (v) partes.push(`${k}: ${v}`);
      }
    }
    return partes.length > 0 ? partes.join(' | ') : 'Sin datos específicos';
  }

  /**
   * Extrae la EPS asignada según el módulo
   */
  function obtenerEps(proc) {
    const d = normalizarDetalle(proc.detalle);
    return d.eps || 'No asignada';
  }

  /**
   * Prepara la estructura tabular de datos a partir de una lista de procesos y parámetros de filtro
   */
  function buildExportData(procesos, { desde = '', hasta = '', tipo = 'all', estado = 'all', usuario = '', busqueda = '', fuente = '' } = {}) {
    const headers = [
      'N°',
      'Radicado',
      'Módulo',
      'Estado Actual',
      'Fecha del Proceso',
      'Nombres',
      'Apellidos',
      'Tipo Doc',
      'Número de Documento',
      'Teléfono / Celular',
      'Dirección de Residencia',
      'Fecha de Nacimiento',
      'Fecha de Expedición',
      'EPS Asignada',
      'Detalles Específicos del Trámite',
      'Descripción del Trámite',
      'Radicado Por',
      'Último Movimiento / Observación'
    ];

    const colWidths = [
      6,   // N°
      16,  // Radicado
      14,  // Módulo
      15,  // Estado Actual
      15,  // Fecha del Proceso
      20,  // Nombres
      20,  // Apellidos
      10,  // Tipo Doc
      18,  // Número de Documento
      16,  // Teléfono / Celular
      28,  // Dirección de Residencia
      16,  // Fecha de Nacimiento
      16,  // Fecha de Expedición
      20,  // EPS Asignada
      36,  // Detalles Específicos
      45,  // Descripción
      18,  // Radicado Por
      35   // Último Movimiento
    ];

    const rows = procesos.map((p, index) => {
      const ultimo = (p.historial && p.historial.length)
        ? p.historial[p.historial.length - 1]
        : (p.ultimaObservacion ? { observacion: p.ultimaObservacion, fecha: p.ultimaFecha, usuario: p.ultimoUsuario } : null);

      let ultimoTexto = 'Sin movimientos';
      if (ultimo) {
        ultimoTexto = ultimo.observacion || 'Cambio de estado';
        if (ultimo.usuario) ultimoTexto += ` (${ultimo.usuario})`;
      }

      return [
        String(index + 1),
        p.id || '',
        p.tipo || '',
        p.estado || '',
        formatearFecha(p.fechaProceso),
        p.nombre || '',
        p.apellidos || '',
        p.tipoDoc || '',
        String(p.numeroDoc || ''),
        String(p.celular || ''),
        p.direccion || '',
        formatearFecha(p.fechaNacimiento),
        formatearFecha(p.fechaExpedicion),
        obtenerEps(p),
        formatearDetalle(p.tipo, p.detalle),
        p.descripcion || '',
        p.registradoPor || 'Sistema',
        ultimoTexto
      ];
    });

    const now = new Date();
    const fechaEmision = now.toLocaleDateString('es-CO', { year: 'numeric', month: '2-digit', day: '2-digit' }) + ' ' +
                         now.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: true });

    let periodoStr = 'Histórico Completo';
    if (desde && hasta) {
      periodoStr = `Del ${formatearFecha(desde)} al ${formatearFecha(hasta)}`;
    } else if (desde) {
      periodoStr = `A partir del ${formatearFecha(desde)}`;
    } else if (hasta) {
      periodoStr = `Hasta el ${formatearFecha(hasta)}`;
    }

    const filtroTipoStr = (tipo && tipo !== 'all') ? tipo : 'Todos los módulos';
    const filtroEstadoStr = (estado && estado !== 'all') ? estado : 'Todos los estados';

    let meta = `Período: ${periodoStr} | Módulo: ${filtroTipoStr} | Estado: ${filtroEstadoStr}`;
    if (busqueda) meta += ` | Búsqueda: "${busqueda}"`;
    meta += ` | Total registros: ${procesos.length} | Emitido: ${fechaEmision} | Por: ${usuario || 'Usuario Activo'}`;
    if (fuente) meta += ` | Fuente: ${fuente}`;

    return {
      title: 'ALCALDÍA MUNICIPAL DE SAPUYES — SECRETARÍA DE SALUD',
      subtitle: 'SISTEMA DE GESTIÓN Y ASEGURAMIENTO EN SALUD — REPORTE OFICIAL DE PROCESOS',
      meta,
      periodoStr,
      headers,
      rows,
      colWidths
    };
  }

  /**
   * Genera el libro Excel (.xlsx) estructurado con estilos y cabeceras institucionales
   */
  function generateXlsx({ title, subtitle, meta, headers, rows, colWidths }) {
    const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

    const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Procesos Aseguramiento" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><name val="Calibri"/><sz val="11"/></font>
    <font><b/><name val="Calibri"/><sz val="11"/><color rgb="FFFFFFFF"/></font>
    <font><b/><name val="Calibri"/><sz val="13"/><color rgb="FF1E3A8A"/></font>
    <font><b/><name val="Calibri"/><sz val="11"/><color rgb="FF1E293B"/></font>
    <font><i/><name val="Calibri"/><sz val="10"/><color rgb="FF64748B"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <!-- 1: Cabecera de tabla: Fondo Azul Institucional, Texto blanco negrita, borde, centrado -->
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <!-- 2: Celda de datos alineada a la izquierda con borde -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment vertical="center"/>
    </xf>
    <!-- 3: Celda de datos centrada con borde -->
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <!-- 4: Título principal -->
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <!-- 5: Subtítulo -->
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <!-- 6: Metadatos del informe -->
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;

    let colsXml = '<cols>';
    colWidths.forEach((w, idx) => {
      colsXml += `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`;
    });
    colsXml += '</cols>';

    let sheetDataXml = '<sheetData>';
    let curRow = 1;

    // Fila 1: Título Institucional
    sheetDataXml += `<row r="${curRow}" customHeight="1" ht="24">`;
    sheetDataXml += `<c r="A${curRow}" t="inlineStr" s="4"><is><t>${escapeXml(title)}</t></is></c>`;
    sheetDataXml += `</row>`;
    curRow++;

    // Fila 2: Subtítulo del Reporte
    sheetDataXml += `<row r="${curRow}" customHeight="1" ht="20">`;
    sheetDataXml += `<c r="A${curRow}" t="inlineStr" s="5"><is><t>${escapeXml(subtitle)}</t></is></c>`;
    sheetDataXml += `</row>`;
    curRow++;

    // Fila 3: Parámetros del Reporte (fechas, módulo, usuario, emisor)
    if (meta) {
      sheetDataXml += `<row r="${curRow}" customHeight="1" ht="18">`;
      sheetDataXml += `<c r="A${curRow}" t="inlineStr" s="6"><is><t>${escapeXml(meta)}</t></is></c>`;
      sheetDataXml += `</row>`;
      curRow++;
    }

    // Fila 4: Espacio separador
    sheetDataXml += `<row r="${curRow}"></row>`;
    curRow++;

    // Fila 5: Cabeceras de Columnas
    const headerRowNum = curRow;
    sheetDataXml += `<row r="${headerRowNum}" customHeight="1" ht="28">`;
    headers.forEach((h, colIdx) => {
      const cellRef = `${getColName(colIdx)}${headerRowNum}`;
      sheetDataXml += `<c r="${cellRef}" t="inlineStr" s="1"><is><t>${escapeXml(h)}</t></is></c>`;
    });
    sheetDataXml += `</row>`;
    curRow++;

    // Filas de datos
    rows.forEach(rowCells => {
      const rowNum = curRow;
      sheetDataXml += `<row r="${rowNum}" customHeight="1" ht="20">`;
      rowCells.forEach((cellVal, colIdx) => {
        const cellRef = `${getColName(colIdx)}${rowNum}`;
        // Centrar columnas clave: N°, Radicado, Módulo, Estado, Fecha Proceso, Tipo Doc, Fecha Nac, Fecha Exp
        const isCenter = [0, 1, 2, 3, 4, 7, 11, 12].includes(colIdx);
        const styleId = isCenter ? 3 : 2;
        sheetDataXml += `<c r="${cellRef}" t="inlineStr" s="${styleId}"><is><t>${escapeXml(cellVal)}</t></is></c>`;
      });
      sheetDataXml += `</row>`;
      curRow++;
    });

    sheetDataXml += '</sheetData>';

    const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  ${sheetDataXml}
</worksheet>`;

    return createZip([
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rels },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
      { name: 'xl/workbook.xml', data: workbook },
      { name: 'xl/styles.xml', data: styles },
      { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml }
    ]);
  }

  /**
   * Genera el archivo CSV delimitado por punto y coma con UTF-8 BOM
   */
  function generateCsv({ headers, rows }) {
    function escapeCsv(val) {
      if (val === null || val === undefined) return '""';
      let s = String(val);
      // Evita la inyección de fórmulas: Excel ejecuta como fórmula un texto que empieza por = + - @
      // (o tabulador / retorno). Se antepone un apóstrofo para que se muestre como texto.
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    }

    const lines = [];
    // Directiva opcional de separador para Excel en español:
    // lines.push('sep=;');
    lines.push(headers.map(escapeCsv).join(';'));
    rows.forEach(r => {
      lines.push(r.map(escapeCsv).join(';'));
    });

    // Byte Order Mark (BOM) UTF-8 para que Excel reconozca tildes y caracteres en español
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    createZip,
    escapeXml,
    getColName,
    formatearFecha,
    formatearDetalle,
    buildExportData,
    generateXlsx,
    generateCsv
  };
}));

