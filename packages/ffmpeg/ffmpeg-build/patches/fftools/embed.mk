RNFF_OBJS := $(sort $(OBJS-ffmpeg) fftools/cmdutils.o fftools/opt_common.o fftools/ffmpeg.o)
$(RNFF_OBJS): CFLAGS += -Isrc/fftools -fPIC -ffile-prefix-map=$(SRC_PATH)=src
rnff: $(RNFF_OBJS)
	@echo $^ > rnff.objects
