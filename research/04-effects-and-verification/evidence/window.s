_l_fits:                                ; @l_fits
	.cfi_startproc
; %bb.0:
	subs	w8, w1, w0
	ccmp	w8, #31, #0, hs
	cset	w0, hi
	ret
	.cfi_endproc
