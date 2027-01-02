#!/usr/bin/env bash

REL_SCRIPT_DIR="`dirname \"$0\"`"
SCRIPT_DIR="`( cd \"$REL_SCRIPT_DIR\" && pwd )`"
PROJECT_DIR="`( cd \"$SCRIPT_DIR/../..\" && pwd )`"


case "$OSTYPE" in
    darwin*) PLATFORM="OSX" ;;
    linux*)  PLATFORM="LINUX" ;;
    bsd*)    PLATFORM="BSD" ;;
    *)       PLATFORM="UNKNOWN" ;;
esac


test_cli_common()
{
    echo ----------------------------------------
    echo Testing common cli behavior...
    CLI_SCRIPT_NAME=${1:?missing_param}.js
    CLI_SCRIPT=${2:-$SCRIPT_DIR/../bin/$CLI_SCRIPT_NAME}
    echo Script: $CLI_SCRIPT

    # should find the minimal help output
    $CLI_SCRIPT 2>&1 < /dev/null | grep -q "Must pipe input or define at least one file\." || {
        $CLI_SCRIPT 2>&1 < /dev/null
        echo "[$CLI_SCRIPT_NAME] Output should be help message."
        exit 1
    }

    $CLI_SCRIPT 2> /dev/null < /dev/null && {
        echo "[$CLI_SCRIPT_NAME (with no parameters)] Return code should be error."
        exit 1
    }

    $CLI_SCRIPT -Z 2> /dev/null < /dev/null && {
        echo "[$CLI_SCRIPT_NAME -Z] Return code for invalid parameter should be error."
        exit 1
    }

    $CLI_SCRIPT -h > /dev/null || {
        echo "[$CLI_SCRIPT_NAME -h] Return code should be success."
        exit 1
    }

    $CLI_SCRIPT -v > /dev/null || {
        echo "[$CLI_SCRIPT_NAME -v] Return code should be success."
        exit 1
    }

    MISSING_FILE="$SCRIPT_DIR/../../../js/bin/missing_file"
    MISSING_FILE_MESSAGE="Unable to open path"
    $CLI_SCRIPT $MISSING_FILE 2> /dev/null && {
        echo "[$CLI_SCRIPT_NAME $MISSING_FILE] Return code should be error."
        exit 1
    }

    $CLI_SCRIPT $MISSING_FILE 2>&1 | grep -q "$MISSING_FILE_MESSAGE" || {
        echo "[$CLI_SCRIPT_NAME $MISSING_FILE] Stderr should have useful message."
        exit 1
    }

    if [ "`$CLI_SCRIPT $MISSING_FILE 2> /dev/null`" != "" ]; then
        echo "[$CLI_SCRIPT_NAME $MISSING_FILE] Stdout should have no text."
        exit 1
    fi

    # css selector_separator option (dashed and underscored forms)
    if [ "$CLI_SCRIPT_NAME" = "css-beautify.js" ]; then
        for SS_FLAG in --selector-separator --selector_separator; do
            SS_OUT=$(echo 'a, b {}' | $CLI_SCRIPT $SS_FLAG none) || {
                echo "[$CLI_SCRIPT_NAME $SS_FLAG none] Return code should be success."
                exit 1
            }
            [ "$SS_OUT" = 'a,b {}' ] || {
                echo "[$CLI_SCRIPT_NAME $SS_FLAG none] Output was not as expected: $SS_OUT"
                exit 1
            }
        done
        # the deprecated option is still accepted
        SS_OUT=$(echo 'a,b {}' | $CLI_SCRIPT --no-selector_separator_newline) && [ "$SS_OUT" = 'a, b {}' ] || {
            echo "[$CLI_SCRIPT_NAME --no-selector_separator_newline] Output was not as expected: $SS_OUT"
            exit 1
        }
        echo 'a,b {}' | $CLI_SCRIPT --selector-separator invalid > /dev/null 2>&1 && {
            echo "[$CLI_SCRIPT_NAME --selector-separator invalid] Return code for invalid value should be error."
            exit 1
        }
    fi

    # html element_brace_style option (dashed and underscored forms)
    if [ "$CLI_SCRIPT_NAME" = "html-beautify.js" ]; then
        EBS_INPUT='<div a="1" b="2" c="3">x</div>'
        EBS_EXPECTED=$'<div a="1"\n     b="2"\n     c="3"\n>x</div>'
        for EBS_FLAG in --element-brace-style --element_brace_style; do
            EBS_OUT=$(echo "$EBS_INPUT" | $CLI_SCRIPT -A force-aligned $EBS_FLAG end-expand) || {
                echo "[$CLI_SCRIPT_NAME $EBS_FLAG end-expand] Return code should be success."
                exit 1
            }
            [ "$EBS_OUT" = "$EBS_EXPECTED" ] || {
                echo "[$CLI_SCRIPT_NAME $EBS_FLAG end-expand] Output was not as expected: $EBS_OUT"
                exit 1
            }
        done
        # html space_before_self_closing_tag option (dashed and underscored forms)
        SBS_INPUT='<img class="a" /><br /><img src=a />'
        SBS_EXPECTED=$'<img class="a"/><br/><img src=a />'
        for SBS_FLAG in --no-space-before-self-closing-tag --no-space_before_self_closing_tag; do
            SBS_OUT=$(echo "$SBS_INPUT" | $CLI_SCRIPT $SBS_FLAG) || {
                echo "[$CLI_SCRIPT_NAME $SBS_FLAG] Return code should be success."
                exit 1
            }
            [ "$SBS_OUT" = "$SBS_EXPECTED" ] || {
                echo "[$CLI_SCRIPT_NAME $SBS_FLAG] Output was not as expected: $SBS_OUT"
                exit 1
            }
        done
        SBS_OUT=$(echo "$SBS_INPUT" | $CLI_SCRIPT) || exit 1
        [ "$SBS_OUT" = '<img class="a" /><br /><img src=a />' ] || {
            echo "[$CLI_SCRIPT_NAME default] space before /> should be kept by default: $SBS_OUT"
            exit 1
        }

        echo "$EBS_INPUT" | $CLI_SCRIPT --element-brace-style invalid > /dev/null 2>&1 && {
            echo "[$CLI_SCRIPT_NAME --element-brace-style invalid] Return code for invalid value should be error."
            exit 1
        }
    fi
}

setup_temp()
{
    mkdir -p target
    TEST_TEMP=$PWD/`mktemp -d target/test_temp_XXXX`
    echo Created $TEST_TEMP...
}

cleanup()
{
    rm -rf $TEST_TEMP && echo Removed $TEST_TEMP...
    test -z $1 || exit $1
}


test_cli_js_beautify()
{
    echo ----------------------------------------
    echo Testing js-beautify cli behavior...
    CLI_SCRIPT=${1:-$SCRIPT_DIR/../bin/js-beautify.js}

    $CLI_SCRIPT $SCRIPT_DIR/../bin/js-beautify.js > /dev/null || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected succeed."
        exit 1
    }

    $CLI_SCRIPT $SCRIPT_DIR/../bin/css-beautify.js > /dev/null || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/css-beautify.js was expected succeed."
        exit 1
    }

    setup_temp
    $CLI_SCRIPT -o $TEST_TEMP/js-beautify-file.js $SCRIPT_DIR/../bin/js-beautify.js && diff $TEST_TEMP/js-beautify-file.js $SCRIPT_DIR/../bin/js-beautify.js || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected to be unchanged."
        cleanup 1
    }

    cat $SCRIPT_DIR/../bin/js-beautify.js | $CLI_SCRIPT -o $TEST_TEMP/js-beautify-pipe.js - && diff $TEST_TEMP/js-beautify-pipe.js $SCRIPT_DIR/../bin/js-beautify.js || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js should have been created in $TEST_TEMP/js-beautify-pipe.js."
        cleanup 1
    }

    $CLI_SCRIPT $SCRIPT_DIR/../bin/js-beautify.js | diff $SCRIPT_DIR/../bin/js-beautify.js - || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected to be unchanged."
        cleanup 1
    }

    node $SCRIPT_DIR/../lib/cli.js $SCRIPT_DIR/../bin/js-beautify.js | diff $SCRIPT_DIR/../bin/js-beautify.js - || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected to be unchanged."
        cleanup 1
    }

    cat $SCRIPT_DIR/../bin/js-beautify.js | $CLI_SCRIPT | diff $SCRIPT_DIR/../bin/js-beautify.js - || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected to be unchanged."
        cleanup 1
    }

    cat $SCRIPT_DIR/../bin/js-beautify.js | $CLI_SCRIPT - | diff $SCRIPT_DIR/../bin/js-beautify.js - || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected to be unchanged."
        cleanup 1
    }
    
    cat $SCRIPT_DIR/../bin/js-beautify.js | $CLI_SCRIPT -f - | diff $SCRIPT_DIR/../bin/js-beautify.js - || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js was expected to be unchanged."
        cleanup 1
    }

    $CLI_SCRIPT -o $TEST_TEMP/js-beautify.js $SCRIPT_DIR/../bin/js-beautify.js && diff $SCRIPT_DIR/../bin/js-beautify.js $TEST_TEMP/js-beautify.js || {
        echo "js-beautify output for $SCRIPT_DIR/../bin/js-beautify.js should have been created in $TEST_TEMP/js-beautify.js."
        cleanup 1
    }

    # ensure new line settings work
    $CLI_SCRIPT -o $TEST_TEMP/js-beautify-n.js -e '\n' $SCRIPT_DIR/../bin/js-beautify.js
    $CLI_SCRIPT -o $TEST_TEMP/js-beautify-rn.js -e '\r\n' $TEST_TEMP/js-beautify-n.js

    # ensure eol processed correctly
    $CLI_SCRIPT -o $TEST_TEMP/js-beautify-n-dash.js --indent-size 2 --eol '\n' $TEST_TEMP/js-beautify-n.js
    $CLI_SCRIPT -o $TEST_TEMP/js-beautify-rn-dash.js --indent-size 2 --eol '\r\n' $TEST_TEMP/js-beautify-n.js
    diff -q $TEST_TEMP/js-beautify-n-dash.js $TEST_TEMP/js-beautify-rn-dash.js && {
        diff $TEST_TEMP/js-beautify-n-dash.js $TEST_TEMP/js-beautify-rn-dash.js | cat -t -e
        echo "js-beautify output for $TEST_TEMP/js-beautify-n-dash.js and $TEST_TEMP/js-beautify-rn-dash.js was expected to be different."
        cleanup 1
    }

    diff -q $TEST_TEMP/js-beautify-n.js $TEST_TEMP/js-beautify-rn.js && {
        diff $TEST_TEMP/js-beautify-n.js $TEST_TEMP/js-beautify-rn.js | cat -t -e
        echo "js-beautify output for $TEST_TEMP/js-beautify-n.js and $TEST_TEMP/js-beautify-rn.js was expected to be different."
        cleanup 1
    }

    $CLI_SCRIPT $TEST_TEMP/js-beautify-n.js | diff -q $TEST_TEMP/js-beautify-n.js - || {
        echo "js-beautify output for $TEST_TEMP/js-beautify-n.js was expected to be unchanged."
        cleanup 1
    }

    $CLI_SCRIPT -e 'auto' $TEST_TEMP/js-beautify-rn.js | diff -q $TEST_TEMP/js-beautify-rn.js - || {
        echo "js-beautify output for $TEST_TEMP/js-beautify-rn.js was expected to be unchanged."
        cleanup 1
    }

    # Glob related tests
    cp -r $PROJECT_DIR/js/src  $TEST_TEMP/
    FILE_RCOUNT=$(find $PROJECT_DIR/js/src -name 't*.js' | grep -c .)
    FILE_COUNT=$(ls $PROJECT_DIR/js/src/*.js | grep -c .)
    MISSING_FILE_GLOB="*/*/missing_file"
    $CLI_SCRIPT $MISSING_FILE_GLOB > /dev/null || {
        echo "[$CLI_SCRIPT_NAME $MISSING_FILE_GLOB] Return code should be success for globs."
        exit 1
    }


    if [ "$FILE_COUNT" != "$(cd $TEST_TEMP && $CLI_SCRIPT 'src/*.js' | grep -c .)" ]; then
        echo "js-beautify output for 'src/*.js' was expected have $FILE_COUNT files."
        echo $(cd $TEST_TEMP && $CLI_SCRIPT 'src/*.js')
        cleanup 1
    fi

    if [ "$FILE_COUNT" != "$(cd $TEST_TEMP && $CLI_SCRIPT --file 'src/*.js' | grep -c .)" ]; then
        echo "js-beautify output for 'src/*.js' was expected have $FILE_COUNT files."
        echo $(cd $TEST_TEMP && $CLI_SCRIPT --file 'src/*.js')
        cleanup 1
    fi

    if [ "$FILE_COUNT" != "$(cd $TEST_TEMP && $CLI_SCRIPT --file 'src/cl?.js' --file 'src/??dex.js' | grep -c .)" ]; then
        echo "js-beautify output for --file 'src/cl?.js' --file 'src/??dex.js' was expected have $FILE_COUNT files."
        echo $(cd $TEST_TEMP && $CLI_SCRIPT --file 'src/cl?.js' --file 'src/??dex.js')
        cleanup 1
    fi

    if [ "1" != "$(cd $TEST_TEMP && $CLI_SCRIPT --file 'src/cl?.js' --file 'src/c??.js' 'src/cli.js'  | grep -c .)" ]; then
        echo "js-beautify output for --file 'src/cl?.js' --file 'src/cl?.js' was expected have 1 file."
        echo $(cd $TEST_TEMP && $CLI_SCRIPT --file 'src/cl?.js' --file 'src/c??.js' 'src/cli.js')
        cleanup 1
    fi

    if [ "$FILE_RCOUNT" != "$(cd $TEST_TEMP && $CLI_SCRIPT 'src/**/t*.js' | grep -c .)" ]; then
        echo "js-beautify output for 'src/**/t*.js' was expected have $FILE_RCOUNT files."
        echo $(cd $TEST_TEMP && $CLI_SCRIPT 'src/**/t*.js')
        cleanup 1
    fi

    # A path that exists as-is should be used as a file, even if it looks like a glob (issue #2555).
    # Use paths relative to $TEST_TEMP: Git Bash (MSYS) on Windows does not convert arguments that
    # contain glob characters such as '[' to Windows paths, so an absolute POSIX path like
    # /d/a/... would not exist for node there.
    BRACKETS_DIR="brackets [123]"
    mkdir -p "$TEST_TEMP/$BRACKETS_DIR"
    cp $TEST_TEMP/js-beautify-n.js "$TEST_TEMP/$BRACKETS_DIR/file.js"
    (cd "$TEST_TEMP" && $CLI_SCRIPT "$BRACKETS_DIR/file.js" -o "$BRACKETS_DIR/file_beautified.js" > /dev/null) || {
        echo "[$CLI_SCRIPT_NAME \"$BRACKETS_DIR/file.js\"] Return code should be success for an existing path with glob characters."
        cleanup 1
    }

    if [ ! -f "$TEST_TEMP/$BRACKETS_DIR/file_beautified.js" ]; then
        echo "[$CLI_SCRIPT_NAME \"$BRACKETS_DIR/file.js\"] Output file was expected for an existing path with glob characters."
        cleanup 1
    fi

    diff -q "$TEST_TEMP/$BRACKETS_DIR/file.js" "$TEST_TEMP/$BRACKETS_DIR/file_beautified.js" || {
        echo "[$CLI_SCRIPT_NAME \"$BRACKETS_DIR/file.js\"] Output file was expected to match the (already beautified) input."
        cleanup 1
    }

    # EditorConfig related tests
    cp -r js/test/resources/editorconfig $TEST_TEMP/
    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/example.js --end-with-newline --indent-size 4 -e '\n' $TEST_TEMP/editorconfig/example-base.js
    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/example-ec.js --indent-size 2 -e '\n' $TEST_TEMP/editorconfig/example-base.js

    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/cr/example.js --end-with-newline --indent-size 4 -e '\n' $TEST_TEMP/editorconfig/example-base.js
    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/cr/example-ec.js --indent-size 2 -e '\r' $TEST_TEMP/editorconfig/example-base.js

    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/crlf/example.js --end-with-newline --indent-size 4 -e '\n' $TEST_TEMP/editorconfig/example-base.js
    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/crlf/example-ec.js --indent-size 2 -e '\r\n' $TEST_TEMP/editorconfig/example-base.js

    $CLI_SCRIPT -o $TEST_TEMP/editorconfig/error/example.js --end-with-newline --indent-size 4 -e '\n' $TEST_TEMP/editorconfig/example-base.js

    pushd $TEST_TEMP/editorconfig

    cd $TEST_TEMP/editorconfig/error
    $CLI_SCRIPT --editorconfig $TEST_TEMP/js-beautify-n.js \
    > /dev/null || {
        echo "Invalid editorconfig file should not report error (consistent with the EditorConfig)."
        cleanup 1
    }

    $CLI_SCRIPT --editorconfig example.js \
    > /dev/null || {
        echo "Invalid editorconfig file should not report error (consistent with the EditorConfig)."
        cleanup 1
    }

    # TODO: EditorConfig setting should NOT overide cli setting, but that is
    # the current by-design behavior, due to code limitations.

    # file input scenario
    SCENARIO=a
    cd $TEST_TEMP/editorconfig || exit 1
    $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js example.js \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    cd $TEST_TEMP/editorconfig/crlf || exit 1
    $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js example.js \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    cd $TEST_TEMP/editorconfig/cr || exit 1
    $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js example.js \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    # stdin input to stdout scenario
    SCENARIO=b
    cd $TEST_TEMP/editorconfig || exit 1
    echo "cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig > example-${SCENARIO}.js"
    cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig > example-${SCENARIO}.js \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    cd $TEST_TEMP/editorconfig/crlf || exit 1
    echo "cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig > example-${SCENARIO}.js"
    cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig > example-${SCENARIO}.js \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    cd $TEST_TEMP/editorconfig/cr || exit 1
    echo "cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig > example-${SCENARIO}.js"
    cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig > example-${SCENARIO}.js \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }


    # stdin input to file scenario
    SCENARIO=c
    cd $TEST_TEMP/editorconfig || exit 1
    echo "cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js"
    cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js - \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    cd $TEST_TEMP/editorconfig/crlf || exit 1
    cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js - \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    cd $TEST_TEMP/editorconfig/cr || exit 1
    cat example.js | $CLI_SCRIPT --end-with-newline --indent-size 6 --editorconfig -o example-${SCENARIO}.js - \
    && diff -q example-${SCENARIO}.js example-ec.js || {
        echo "EditorConfig setting should overide cli setting."
        diff example-${SCENARIO}.js example-ec.js | cat -t -e
        cleanup 1
    }

    # indent_style = tab without indent_size, and indent_size = tab
    cd $TEST_TEMP/editorconfig/tab || exit 1
    printf 'function f() {\n\ta()\n}' > example-ec.js
    printf 'function f(){a()}\n' | $CLI_SCRIPT --editorconfig > example.js \
    && diff -q example.js example-ec.js || {
        echo "EditorConfig indent_style = tab should indent with tabs."
        cat -t -e example.js
        cleanup 1
    }

    printf 'a {\n\tb: c\n}' > example-ec.css
    printf 'a{b:c}\n' | $SCRIPT_DIR/../bin/css-beautify.js --editorconfig > example.css \
    && diff -q example.css example-ec.css || {
        echo "EditorConfig indent_style = tab should indent css with tabs."
        cat -t -e example.css
        cleanup 1
    }

    printf 'function f() {\n    a()\n}' > explicit-ec.js
    printf 'function f(){a()}\n' | $CLI_SCRIPT --indent-size 6 --editorconfig -o explicit.js - \
    && diff -q explicit.js explicit-ec.js || {
        echo "EditorConfig indent_size = tab without tab_width should use the default size."
        cat -t -e explicit.js
        cleanup 1
    }

    popd
    # End EditorConfig

    # ensure unchanged files are not overwritten
    $CLI_SCRIPT -o $TEST_TEMP/js-beautify.js $SCRIPT_DIR/../bin/js-beautify.js
    cp -p $TEST_TEMP/js-beautify.js $TEST_TEMP/js-beautify-old.js
    touch $TEST_TEMP/js-beautify.js
    sleep 2
    touch $TEST_TEMP/js-beautify-old.js
    $CLI_SCRIPT -r $TEST_TEMP/js-beautify.js && test $TEST_TEMP/js-beautify.js -nt $TEST_TEMP/js-beautify-old.js && {
        echo "js-beautify should not replace unchanged file $TEST_TEMP/js-beautify.js when using -r"
        cleanup 1
    }

    $CLI_SCRIPT -o $TEST_TEMP/js-beautify.js $TEST_TEMP/js-beautify.js && test $TEST_TEMP/js-beautify.js -nt $TEST_TEMP/js-beautify-old.js && {
        echo "js-beautify should not replace unchanged file $TEST_TEMP/js-beautify.js when using -o and same file name"
        cleanup 1
    }

    $CLI_SCRIPT -o $TEST_TEMP/js-beautify.js $TEST_TEMP/js-beautify-old.js && test $TEST_TEMP/js-beautify.js -nt $TEST_TEMP/js-beautify-old.js && {
        echo "js-beautify should not replace unchanged file $TEST_TEMP/js-beautify.js when using -o and different file name"
        cleanup 1
    }

    $CLI_SCRIPT $SCRIPT_DIR/../bin/css-beautify.js | diff -q $SCRIPT_DIR/../bin/css-beautify.js - && {
        echo "js-beautify output for $SCRIPT_DIR/../bin/css-beautify.js was expected to be different."
        cleanup 1
    }

    unset HOME
    unset USERPROFILE
    $CLI_SCRIPT -o $TEST_TEMP/example1-default.js $SCRIPT_DIR/resources/example1.js || exit 1

    $CLI_SCRIPT -o $TEST_TEMP/example1-sanity.js $TEST_TEMP/example1-default.js || exit 1
    diff -q $TEST_TEMP/example1-default.js $TEST_TEMP/example1-sanity.js || {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be identical after no change in settings."
        cleanup 1
    }

    cd $SCRIPT_DIR/resources/configerror
    $CLI_SCRIPT $TEST_TEMP/example1-default.js 2>&1 |  grep -q "Error while loading beautifier configuration\." || {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be configration load error message."
        cleanup 1
    }

    cd $SCRIPT_DIR/resources/indent11chars
    $CLI_SCRIPT $TEST_TEMP/example1-default.js | diff -q $TEST_TEMP/example1-default.js - && {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be different based on CWD settings."
        cleanup 1
    }

    cd $SCRIPT_DIR/resources/indent11chars/subDir1/subDir2
    $CLI_SCRIPT $TEST_TEMP/example1-default.js | diff -q $TEST_TEMP/example1-default.js - && {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be different based on CWD parent folder settings."
        cleanup 1
    }
    cd $SCRIPT_DIR

    export HOME=$SCRIPT_DIR/resources/indent11chars
    $CLI_SCRIPT $TEST_TEMP/example1-default.js | diff -q $TEST_TEMP/example1-default.js - && {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be different based on HOME settings."
        cleanup 1
    }

    $CLI_SCRIPT -o $TEST_TEMP/example1-indent11chars.js $TEST_TEMP/example1-default.js

    unset HOME
    export USERPROFILE=$SCRIPT_DIR/resources/indent11chars
    # node -p 'process.env["USERPROFILE"] || process.env["HOME"] || "unset"'
    $CLI_SCRIPT $TEST_TEMP/example1-default.js | diff -q $TEST_TEMP/example1-indent11chars.js - || {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be identical for same HOME and USERPROFILE settings."
        cleanup 1
    }

    $CLI_SCRIPT $TEST_TEMP/example1-default.js | diff -q $TEST_TEMP/example1-default.js - && {
        echo "js-beautify output for $TEST_TEMP/example1-default.js was expected to be different based on USERPROFILE settings."
        cleanup 1
    }

    #meta-parameter brace_style
    $CLI_SCRIPT -b 'invalid' $TEST_TEMP/example1-default.js > /dev/null && {
    echo "[$CLI_SCRIPT_NAME -b 'invalid' $TEST_TEMP/example1-default.js] Return code for invalid brace_style meta-parameter should be error."
    cleanup 1
    }
    $CLI_SCRIPT -b 'expand,preserve-inline,invalid' $TEST_TEMP/example1-default.js > /dev/null && {
    echo "[$CLI_SCRIPT_NAME -b 'expand,preserve-inline,invalid' $TEST_TEMP/example1-default.js] Return code for invalid brace_style meta-parameter should be error."
    cleanup 1
    }
    $CLI_SCRIPT -b 'preserve-inline' $TEST_TEMP/example1-default.js > /dev/null || {
    echo "[$CLI_SCRIPT_NAME -b 'preserve-inline' $TEST_TEMP/example1-default.js] Return code for only one part of valid brace_style meta-parameter should be success (uses default where it can)."
    cleanup 1
    }

    cleanup
}

test_cli_check()
{
    echo ----------------------------------------
    echo Testing --check cli behavior...
    JS_CLI=${1:-$SCRIPT_DIR/../bin/js-beautify.js}
    CSS_CLI=${2:-$SCRIPT_DIR/../bin/css-beautify.js}
    HTML_CLI=${3:-$SCRIPT_DIR/../bin/html-beautify.js}

    setup_temp
    mkdir -p $TEST_TEMP/check
    printf 'function a(){return 1;}\n' > $TEST_TEMP/check/ugly.js
    cp $TEST_TEMP/check/ugly.js $TEST_TEMP/ugly-original.js
    # let the beautifier produce the "already beautified" file so the test does not depend on defaults
    $JS_CLI -o $TEST_TEMP/check/clean.js $TEST_TEMP/ugly-original.js > /dev/null

    $JS_CLI --check $TEST_TEMP/check/clean.js > $TEST_TEMP/out.txt || {
        echo "[js-beautify --check clean.js] Return code should be success for a beautified file."
        cleanup 1
    }
    if [ -s $TEST_TEMP/out.txt ]; then
        cat $TEST_TEMP/out.txt
        echo "[js-beautify --check clean.js] Stdout should be empty for a beautified file."
        cleanup 1
    fi

    $JS_CLI --check $TEST_TEMP/check/ugly.js > $TEST_TEMP/out.txt && {
        echo "[js-beautify --check ugly.js] Return code should be error for a file that is not beautified."
        cleanup 1
    }
    grep -q "would beautify .*ugly.js" $TEST_TEMP/out.txt || {
        cat $TEST_TEMP/out.txt
        echo "[js-beautify --check ugly.js] Stdout should name the file that would be beautified."
        cleanup 1
    }
    cmp -s $TEST_TEMP/check/ugly.js $TEST_TEMP/ugly-original.js || {
        echo "[js-beautify --check ugly.js] File should not be modified."
        cleanup 1
    }

    # several files normally implies --replace; --check must still not write anything
    $JS_CLI --check $TEST_TEMP/check/clean.js $TEST_TEMP/check/ugly.js > $TEST_TEMP/out.txt && {
        echo "[js-beautify --check clean.js ugly.js] Return code should be error when any file is not beautified."
        cleanup 1
    }
    grep -q "clean.js" $TEST_TEMP/out.txt && {
        cat $TEST_TEMP/out.txt
        echo "[js-beautify --check clean.js ugly.js] Stdout should only list files that would be beautified."
        cleanup 1
    }
    cmp -s $TEST_TEMP/check/ugly.js $TEST_TEMP/ugly-original.js || {
        echo "[js-beautify --check clean.js ugly.js] Files should not be modified."
        cleanup 1
    }

    # Globs are run from inside $TEST_TEMP with relative patterns: Git Bash (MSYS) on Windows does not
    # convert arguments containing glob characters to Windows paths, so an absolute POSIX path
    # would match nothing there.
    (cd $TEST_TEMP && $JS_CLI --check 'check/*.js' > out-glob.txt 2> err-glob.txt) && {
        echo "[js-beautify --check 'check/*.js'] Return code should be error when a matched file is not beautified."
        cleanup 1
    }
    grep -q "would beautify check.ugly.js" $TEST_TEMP/out-glob.txt || {
        cat $TEST_TEMP/out-glob.txt $TEST_TEMP/err-glob.txt
        echo "[js-beautify --check 'check/*.js'] Stdout should name the matched file that would be beautified."
        cleanup 1
    }
    if [ -s $TEST_TEMP/err-glob.txt ]; then
        cat $TEST_TEMP/err-glob.txt
        echo "[js-beautify --check 'check/*.js'] Stderr should be empty when the pattern matches files."
        cleanup 1
    fi

    # a pattern that matches nothing must fail with a message naming it, even with --quiet,
    # and without a message when --check is not given
    (cd $TEST_TEMP && $JS_CLI --check 'nomatch/*.js' > out-nomatch.txt 2> err-nomatch.txt) && {
        echo "[js-beautify --check 'nomatch/*.js'] Return code should be error when a pattern matches no files."
        cleanup 1
    }
    grep -q 'nomatch/\*\.js' $TEST_TEMP/err-nomatch.txt || {
        cat $TEST_TEMP/err-nomatch.txt
        echo "[js-beautify --check 'nomatch/*.js'] Stderr should name the pattern that matched no files."
        cleanup 1
    }
    (cd $TEST_TEMP && $JS_CLI --check --quiet 'nomatch/*.js' > /dev/null 2> err-nomatch.txt) && {
        echo "[js-beautify --check --quiet 'nomatch/*.js'] Return code should be error when a pattern matches no files."
        cleanup 1
    }
    grep -q 'nomatch/\*\.js' $TEST_TEMP/err-nomatch.txt || {
        cat $TEST_TEMP/err-nomatch.txt
        echo "[js-beautify --check --quiet 'nomatch/*.js'] Stderr should name the pattern even with --quiet."
        cleanup 1
    }
    # other patterns are still checked
    (cd $TEST_TEMP && $JS_CLI --check 'nomatch/*.js' 'check/*.js' > out-nomatch.txt 2> err-nomatch.txt) && {
        echo "[js-beautify --check 'nomatch/*.js' 'check/*.js'] Return code should be error."
        cleanup 1
    }
    grep -q 'nomatch/\*\.js' $TEST_TEMP/err-nomatch.txt || {
        cat $TEST_TEMP/err-nomatch.txt
        echo "[js-beautify --check 'nomatch/*.js' 'check/*.js'] Stderr should name the unmatched pattern."
        cleanup 1
    }
    grep -q "would beautify check.ugly.js" $TEST_TEMP/out-nomatch.txt || {
        cat $TEST_TEMP/out-nomatch.txt
        echo "[js-beautify --check 'nomatch/*.js' 'check/*.js'] The other pattern should still be checked."
        cleanup 1
    }
    # a matching pattern whose files are all beautified does not fail
    mkdir -p $TEST_TEMP/check-clean
    cp $TEST_TEMP/check/clean.js $TEST_TEMP/check-clean/clean.js
    (cd $TEST_TEMP && $JS_CLI --check 'check-clean/*.js' > /dev/null 2> err-nomatch.txt) || {
        cat $TEST_TEMP/err-nomatch.txt
        echo "[js-beautify --check 'check-clean/*.js'] Return code should be success when all matched files are beautified."
        cleanup 1
    }
    # without --check, a pattern that matches nothing is still silent success
    (cd $TEST_TEMP && $JS_CLI 'nomatch/*.js' > /dev/null 2> err-nomatch.txt) || {
        echo "[js-beautify 'nomatch/*.js'] Return code should be success without --check."
        cleanup 1
    }
    if [ -s $TEST_TEMP/err-nomatch.txt ]; then
        cat $TEST_TEMP/err-nomatch.txt
        echo "[js-beautify 'nomatch/*.js'] Stderr should be empty without --check."
        cleanup 1
    fi

    $JS_CLI --check -r $TEST_TEMP/check/ugly.js > /dev/null
    cmp -s $TEST_TEMP/check/ugly.js $TEST_TEMP/ugly-original.js || {
        echo "[js-beautify --check -r ugly.js] File should not be modified."
        cleanup 1
    }

    $JS_CLI --check -o $TEST_TEMP/check-outfile.js $TEST_TEMP/check/ugly.js > /dev/null
    if [ -e $TEST_TEMP/check-outfile.js ]; then
        echo "[js-beautify --check -o check-outfile.js ugly.js] Outfile should not be written."
        cleanup 1
    fi

    $JS_CLI --check -q $TEST_TEMP/check/ugly.js > $TEST_TEMP/out.txt && {
        echo "[js-beautify --check -q ugly.js] Return code should be error."
        cleanup 1
    }
    if [ -s $TEST_TEMP/out.txt ]; then
        cat $TEST_TEMP/out.txt
        echo "[js-beautify --check -q ugly.js] Stdout should be empty."
        cleanup 1
    fi

    cat $TEST_TEMP/check/ugly.js | $JS_CLI --check - > $TEST_TEMP/out.txt && {
        echo "[js-beautify --check -] Return code should be error for stdin that is not beautified."
        cleanup 1
    }
    grep -q "would beautify stdin" $TEST_TEMP/out.txt || {
        cat $TEST_TEMP/out.txt
        echo "[js-beautify --check -] Stdout should report stdin."
        cleanup 1
    }

    cat $TEST_TEMP/check/clean.js | $JS_CLI --check - > $TEST_TEMP/out.txt || {
        echo "[js-beautify --check -] Return code should be success for beautified stdin."
        cleanup 1
    }
    if [ -s $TEST_TEMP/out.txt ]; then
        cat $TEST_TEMP/out.txt
        echo "[js-beautify --check -] Stdout should be empty for beautified stdin (no code is printed)."
        cleanup 1
    fi

    printf 'a{color:red}\n' > $TEST_TEMP/check/ugly.css
    $CSS_CLI -o $TEST_TEMP/check/clean.css $TEST_TEMP/check/ugly.css > /dev/null
    $CSS_CLI --check $TEST_TEMP/check/clean.css > /dev/null || {
        echo "[css-beautify --check clean.css] Return code should be success."
        cleanup 1
    }
    $CSS_CLI --check $TEST_TEMP/check/ugly.css > /dev/null && {
        echo "[css-beautify --check ugly.css] Return code should be error."
        cleanup 1
    }

    printf '<div><p>hi</p></div>\n' > $TEST_TEMP/check/ugly.html
    $HTML_CLI -o $TEST_TEMP/check/clean.html $TEST_TEMP/check/ugly.html > /dev/null
    $HTML_CLI --check $TEST_TEMP/check/clean.html > /dev/null || {
        echo "[html-beautify --check clean.html] Return code should be success."
        cleanup 1
    }
    $HTML_CLI --check $TEST_TEMP/check/ugly.html > /dev/null && {
        echo "[html-beautify --check ugly.html] Return code should be error."
        cleanup 1
    }


    (cd $TEST_TEMP && $CSS_CLI --check --quiet 'nomatch/*.css' > /dev/null 2> err-nomatch.txt) && {
        echo "[css-beautify --check --quiet 'nomatch/*.css'] Return code should be error when a pattern matches no files."
        cleanup 1
    }
    grep -q 'nomatch/\*\.css' $TEST_TEMP/err-nomatch.txt || {
        cat $TEST_TEMP/err-nomatch.txt
        echo "[css-beautify --check --quiet 'nomatch/*.css'] Stderr should name the pattern that matched no files."
        cleanup 1
    }

    (cd $TEST_TEMP && $HTML_CLI --check --quiet 'nomatch/*.html' > /dev/null 2> err-nomatch.txt) && {
        echo "[html-beautify --check --quiet 'nomatch/*.html'] Return code should be error when a pattern matches no files."
        cleanup 1
    }
    grep -q 'nomatch/\*\.html' $TEST_TEMP/err-nomatch.txt || {
        cat $TEST_TEMP/err-nomatch.txt
        echo "[html-beautify --check --quiet 'nomatch/*.html'] Stderr should name the pattern that matched no files."
        cleanup 1
    }

    cleanup
}

test_cli_invalid_utf8()
{
    echo ----------------------------------------
    echo Testing input that is not valid UTF-8...
    JS_CLI=${1:-$SCRIPT_DIR/../bin/js-beautify.js}
    CSS_CLI=${2:-$SCRIPT_DIR/../bin/css-beautify.js}
    HTML_CLI=${3:-$SCRIPT_DIR/../bin/html-beautify.js}

    setup_temp

    # windows-1251 text: decoding it as UTF-8 would replace the letters with U+FFFD
    printf 'var s="\317\360\350";a(s)\n' > $TEST_TEMP/invalid.js
    printf 'a{content:"\317\360\350"}\n' > $TEST_TEMP/invalid.css
    printf '<div><p>\317\360\350</p></div>\n' > $TEST_TEMP/invalid.html

    for INVALID_TYPE in js css html; do
        case $INVALID_TYPE in
            js)   INVALID_CLI=$JS_CLI ;;
            css)  INVALID_CLI=$CSS_CLI ;;
            html) INVALID_CLI=$HTML_CLI ;;
        esac
        INVALID_FILE=$TEST_TEMP/invalid.$INVALID_TYPE
        cp $INVALID_FILE $TEST_TEMP/original

        $INVALID_CLI -r $INVALID_FILE > /dev/null 2> $TEST_TEMP/err.txt && {
            echo "[$INVALID_TYPE-beautify -r invalid.$INVALID_TYPE] Return code should be error."
            cleanup 1
        }
        grep -q "invalid.$INVALID_TYPE.*not valid UTF-8" $TEST_TEMP/err.txt || {
            cat $TEST_TEMP/err.txt
            echo "[$INVALID_TYPE-beautify -r invalid.$INVALID_TYPE] Stderr should name the file that is not valid UTF-8."
            cleanup 1
        }
        cmp -s $INVALID_FILE $TEST_TEMP/original || {
            echo "[$INVALID_TYPE-beautify -r invalid.$INVALID_TYPE] File should not be modified."
            cleanup 1
        }

        cat $INVALID_FILE | $INVALID_CLI - > $TEST_TEMP/out.txt 2> $TEST_TEMP/err.txt && {
            echo "[$INVALID_TYPE-beautify -] Return code should be error for stdin that is not valid UTF-8."
            cleanup 1
        }
        grep -q "stdin.*not valid UTF-8" $TEST_TEMP/err.txt || {
            cat $TEST_TEMP/err.txt
            echo "[$INVALID_TYPE-beautify -] Stderr should say that stdin is not valid UTF-8."
            cleanup 1
        }
        if [ -s $TEST_TEMP/out.txt ]; then
            echo "[$INVALID_TYPE-beautify -] Stdout should be empty for stdin that is not valid UTF-8."
            cleanup 1
        fi
    done

    # valid UTF-8 outside ASCII, with a byte order mark, is still accepted from a file and from stdin
    printf '\357\273\277a = "\303\251\360\237\230\200";' > $TEST_TEMP/valid.js
    $JS_CLI $TEST_TEMP/valid.js > $TEST_TEMP/out-file.txt
    cat $TEST_TEMP/valid.js | $JS_CLI - > $TEST_TEMP/out-stdin.txt
    grep -q "$(printf '\303\251\360\237\230\200')" $TEST_TEMP/out-file.txt || {
        echo "[js-beautify valid.js] Output should keep the UTF-8 text."
        cleanup 1
    }
    cmp -s $TEST_TEMP/out-file.txt $TEST_TEMP/out-stdin.txt || {
        echo "[js-beautify -] Output should be the same for a file and for stdin."
        cleanup 1
    }

    cleanup
}

main() {
    test_cli_common css-beautify
    test_cli_common html-beautify
    test_cli_common js-beautify

    test_cli_common css-beautify $SCRIPT_DIR/../../build/node_modules/.bin/css-beautify
    test_cli_common html-beautify $SCRIPT_DIR/../../build/node_modules/.bin/html-beautify
    test_cli_common js-beautify $SCRIPT_DIR/../../build/node_modules/.bin/js-beautify


    test_cli_js_beautify
    test_cli_check
    test_cli_check $SCRIPT_DIR/../../build/node_modules/.bin/js-beautify $SCRIPT_DIR/../../build/node_modules/.bin/css-beautify $SCRIPT_DIR/../../build/node_modules/.bin/html-beautify
    test_cli_invalid_utf8
    test_cli_invalid_utf8 $SCRIPT_DIR/../../build/node_modules/.bin/js-beautify $SCRIPT_DIR/../../build/node_modules/.bin/css-beautify $SCRIPT_DIR/../../build/node_modules/.bin/html-beautify

    echo ----------------------------------------
    echo $0 - PASSED.
    echo ----------------------------------------
}

(main $*)
