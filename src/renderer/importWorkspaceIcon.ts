import { workspaceIconSize } from '../workspace'

// 原图只在当前窗口解码。将完整图案等比缩入透明方形，保留 SVG 图标的透明背景。
export async function importWorkspaceIcon(file: File) {
  if (file.size > 16 * 1024 * 1024) throw new Error('图片太大，请选择不超过 16 MB 的图片。')
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const { naturalWidth: width, naturalHeight: height } = image
    if (!width || !height) throw new Error()
    const size = workspaceIconSize
    const scale = size / Math.max(width, height)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const context = canvas.getContext('2d')!
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, (size - width * scale) / 2, (size - height * scale) / 2, width * scale, height * scale)
    return canvas.toDataURL('image/png')
  } catch {
    throw new Error('无法读取这张图片，请换一张 PNG、JPG、WebP 或 SVG 图片。')
  } finally {
    URL.revokeObjectURL(url)
  }
}
