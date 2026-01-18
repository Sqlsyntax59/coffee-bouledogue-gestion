import Image from 'next/image'

export default function Watermark() {
  return (
    <div className="fixed inset-0 flex items-center justify-center pointer-events-none z-[1] mix-blend-multiply">
      <Image
        src="/boule.png"
        alt=""
        width={1200}
        height={1200}
        className="w-[140vw] h-auto opacity-[0.15] select-none"
        priority
      />
    </div>
  )
}
