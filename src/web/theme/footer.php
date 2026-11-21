</div>
</div>
<script src="<?php echo $OJ_CDN_URL."/theme"?>/js/semantic.min.js"></script>
    <style>
    .footer {
        line-height: 1.4285em;
        font-family: "Lato", "Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft Yahei", "WenQuanYi Micro Hei", "Droid Sans Fallback", "sans-serif";
        box-sizing: inherit;
        padding: 0 !important;
        border: none !important;
        color: #888;
        font-size: 1rem;
        margin: 35px 0 14px !important;
        position: relative;
        width: 100%;
        bottom: 0;
        background: none transparent;
        border-radius: 0;
        box-shadow: none;
    }
    </style>
    <?php include(dirname(__FILE__)."/js.php"); if (function_exists('frontend_v2_mount')) frontend_v2_mount();?>
    <div class="footer">
        <div class="ui center aligned container" title="如果你想移除这个信息，请编辑theme/footer.php" >
            <div>ZSTUOJ is powered by HUSTOJ, Authored by awdec</div>
         <!--   <div> Running on <a href='https://debian.org' target='_blank'>Debian11</a> / <a href='https://www.loongson.cn' target='_blank'>Loongson 3A3000</a> </div> -->
            <?php if ($OJ_BEIAN) { ?>
            <div>
            <img src="/image/icp.png">
                <a href="https://beian.miit.gov.cn/" style="text-decoration: none; color: #444444;"
                    target="_blank"><?php echo $OJ_BEIAN; ?></a>
            </div>
            <?php } ?>
        </div>
    </div>
    </div>
<?php if (isset($_SESSION[$OJ_NAME.'_user_id'])){ ?>
        <iframe id="sk" src="/api/session.php" style="display:none"></iframe>
        <script>
        $(document).ready(function(){
                window.setTimeout("$('#sk').attr('src','/api/session.php');",1200000);
        });
        </script>

<?php } ?>


</body>

</html>
