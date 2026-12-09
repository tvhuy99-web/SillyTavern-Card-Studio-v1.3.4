// Card export logic is independent of the presentation component.
export function prepareCharacterExport(sourceCard, lorebooks) {
      let exportCard = JSON.parse(JSON.stringify(sourceCard));
      if (exportCard.attached_lorebooks && exportCard.attached_lorebooks.length > 0) {
        let attachedNames = exportCard.attached_lorebooks;
        let mergedEntries = [...(exportCard.char_book?.entries || [])];
        attachedNames.forEach(lorebookName => {
          let lorebook = lorebooks.find(item => item.name === lorebookName);
          let alreadyIncluded = mergedEntries.some(entry => entry.source_lorebook === lorebookName);
          if (lorebook && lorebook.book.entries && !alreadyIncluded) {
            let clonedEntries = JSON.parse(JSON.stringify(lorebook.book.entries));
            clonedEntries.forEach(entry => {
              entry.source_lorebook = lorebookName;
              entry.uid ||= `embed_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
            });
            mergedEntries.push(...clonedEntries);
          }
        });
        exportCard.char_book ||= {
          entries: []
        };
        exportCard.char_book.entries = mergedEntries;
        delete exportCard.attached_lorebooks;
      }
      exportCard.char_book && 0 === exportCard.char_book.entries.length && delete exportCard.char_book;
      return exportCard;
    }

export async function exportCharacterFile({ fileName, card, avatarFile, exportFormat, prepareCardForExport, buildExportCard, downloadBlob, isPngBytes, createPngTextChunk, encodeBase64Utf8, resolveExportSpec, setIsExporting, setExportError }) {
      let exportCard = prepareCardForExport(card);
      if ("json" === exportFormat) {
        let json = JSON.stringify(buildExportCard(exportCard), null, 2);
        downloadBlob(new Blob([json], { type: "application/json;charset=utf-8" }), fileName);
        return;
      }
      if (!card || !avatarFile) return;
      setIsExporting(true);
      setExportError("");
      try {
        await (async (cardData, sourceFile, downloadName) => {
          let pngWithMetadata = ((arrayBuffer, cardData) => {
            let bytes = new Uint8Array(arrayBuffer);
            if (!isPngBytes(bytes)) throw Error("Avatar không phải PNG hợp lệ sau khi chuyển đổi.");
            let view = new DataView(arrayBuffer);
            let chunks = [];
            let endChunk = null;
            let offset = 8;
            let chunkCount = 0;
            for (; offset < bytes.byteLength;) {
              if (++chunkCount > 1e5 || offset + 12 > bytes.byteLength) throw Error("Cấu trúc chunk PNG không hợp lệ.");
              let chunkLength = view.getUint32(offset);
              let nextOffset = offset + 12 + chunkLength;
              if (nextOffset > bytes.byteLength || nextOffset <= offset) throw Error("PNG có chunk vượt quá giới hạn tệp.");
              let chunkType = new TextDecoder("latin1").decode(bytes.subarray(offset + 4, offset + 8));
              let chunk = bytes.slice(offset, nextOffset);
              if ("IEND" === chunkType) {
                endChunk = chunk;
                break;
              }
              let isCardMetadata = false;
              if ("tEXt" === chunkType) {
                let chunkData = bytes.subarray(offset + 8, offset + 8 + chunkLength);
                let separator = chunkData.indexOf(0);
                if (separator > 0) {
                  let keyword = new TextDecoder("latin1").decode(chunkData.subarray(0, separator)).toLowerCase();
                  isCardMetadata = "chara" === keyword || "ccv3" === keyword;
                }
              }
              isCardMetadata || chunks.push(chunk);
              offset = nextOffset;
            }
            if (!endChunk) throw Error("PNG bị hỏng hoặc thiếu chunk IEND.");
            let metadataChunks = [createPngTextChunk("chara", encodeBase64Utf8(JSON.stringify(buildExportCard(cardData, "v2"))))];
            if (exportFormat === "png-v3" || (exportFormat === "png" && "v3" === resolveExportSpec(cardData, "auto"))) {
              metadataChunks.push(createPngTextChunk("ccv3", encodeBase64Utf8(JSON.stringify(buildExportCard(cardData, "v3")))));
            }
            let totalBytes = 8 + [...chunks, ...metadataChunks, endChunk].reduce((total, chunk) => total + chunk.length, 0);
            let output = new Uint8Array(totalBytes);
            output.set(bytes.subarray(0, 8));
            let writeOffset = 8;
            for (let chunk of [...chunks, ...metadataChunks, endChunk]) {
              output.set(chunk, writeOffset);
              writeOffset += chunk.length;
            }
            return output;
          })(await (async file => {
            let bytes = new Uint8Array(await file.arrayBuffer());
            if (isPngBytes(bytes)) return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            let imageSource;
            let canvas = document.createElement("canvas");
            let width = 0;
            let height = 0;
            let cleanup = () => {};
            if ("function" == typeof createImageBitmap) {
              let bitmap = await createImageBitmap(file);
              width = bitmap.width;
              height = bitmap.height;
              imageSource = bitmap;
              cleanup = () => bitmap.close();
            } else {
              let url = URL.createObjectURL(file);
              let image = new Image();
              try {
                await new Promise((resolve, reject) => {
                  image.onload = () => resolve();
                  image.onerror = () => reject(Error("Trình duyệt không thể giải mã ảnh avatar này."));
                  image.src = url;
                });
              } catch (error) {
                URL.revokeObjectURL(url);
                throw error;
              }
              width = image.naturalWidth;
              height = image.naturalHeight;
              imageSource = image;
              cleanup = () => URL.revokeObjectURL(url);
            }
            try {
              if (!width || !height || width * height > 1e8) throw Error("Kích thước avatar không hợp lệ hoặc quá lớn.");
              canvas.width = width;
              canvas.height = height;
              let context = canvas.getContext("2d");
              if (!context) throw Error("Trình duyệt không hỗ trợ chuyển avatar sang PNG.");
              context.drawImage(imageSource, 0, 0);
            } finally {
              cleanup();
            }
            return (await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("Không thể chuyển avatar sang PNG.")), "image/png"))).arrayBuffer();
          })(sourceFile), cardData);
          downloadBlob(new Blob([Uint8Array.from(pngWithMetadata).buffer], { type: "image/png" }), downloadName);
        })(exportCard, avatarFile, fileName);
      } catch (error) {
        setExportError(error instanceof Error ? `Lỗi xuất PNG: ${error.message}` : "Đã xảy ra lỗi không xác định khi xuất tệp PNG.");
      } finally {
        setIsExporting(false);
      }
}
