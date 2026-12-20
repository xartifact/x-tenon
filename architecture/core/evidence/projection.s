	.build_version macos, 11, 0
	.section	__TEXT,__text,regular,pure_instructions
	.globl	__RNvCs8pOMSm0FeEy_10projection6origin
	.p2align	2
__RNvCs8pOMSm0FeEy_10projection6origin:
	.cfi_startproc
	cmp	x1, x3
	ccmp	x1, #0, #0, hs
	b.ne	LBB0_2
	mov	w0, #0
	ret
LBB0_2:
	cmp	x1, x3
	csel	x8, x0, x2, hs
	ldrb	w0, [x8]
	ret
	.cfi_endproc

	.globl	__RNvCs8pOMSm0FeEy_10projection6scoped
__RNvCs8pOMSm0FeEy_10projection6scoped = __RNvCs8pOMSm0FeEy_10projection6origin
.subsections_via_symbols
